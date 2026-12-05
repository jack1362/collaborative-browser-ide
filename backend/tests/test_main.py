import pytest
from fastapi.testclient import TestClient

from backend.app.main import app, rooms


@pytest.fixture(autouse=True)
def clear_rooms() -> None:
    rooms.clear()
    yield
    rooms.clear()


def test_health_check() -> None:
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_websocket_sync_relay_and_heartbeat() -> None:
    with TestClient(app) as client:
        with client.websocket_connect(
            "/ws?project=test-room&client_id=1"
        ) as first:
            initial_sync = first.receive_json()
            assert initial_sync == {
                "type": "sync",
                "updates": [],
                "awarenessUpdates": [],
                "initialize": True,
            }

            first.send_json(
                {"type": "document-update", "update": "first-update"}
            )

            with client.websocket_connect(
                "/ws?project=test-room&client_id=2"
            ) as second:
                second_sync = second.receive_json()
                assert second_sync["type"] == "sync"
                assert second_sync["updates"] == ["first-update"]
                assert second_sync["initialize"] is False

                first.send_json({"type": "awareness", "update": "presence"})
                assert second.receive_json() == {
                    "type": "awareness",
                    "update": "presence",
                }

                second.send_json({"type": "ping"})
                assert second.receive_json() == {"type": "pong"}
