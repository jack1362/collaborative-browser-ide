import json
import logging
import os
from contextlib import closing
from http.client import HTTPSConnection, HTTPException
from time import perf_counter
from urllib.parse import urlsplit

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

MAX_BODY_BYTES = 65_536
CHECKS = {"frontend": "/", "backend": "/health"}


def check_endpoint(host, endpoint, path):
    started = perf_counter()
    try:
        with closing(HTTPSConnection(host, timeout=5)) as connection:
            connection.request(
                "GET",
                path,
                headers={
                    "Cache-Control": "no-cache",
                    "User-Agent": "CollabIDE-UptimeMonitor/1.0",
                },
            )
            response = connection.getresponse()
            if response.status != 200:
                raise ValueError(f"HTTP {response.status}")
            body = response.read(MAX_BODY_BYTES + 1)

        if len(body) > MAX_BODY_BYTES:
            raise ValueError("Response exceeded the check size limit")
        if endpoint == "frontend" and b"<title>Collab IDE</title>" not in body:
            raise ValueError("Homepage did not contain the Collab IDE title")
        if endpoint == "backend" and json.loads(body) != {"status": "ok"}:
            raise ValueError("Backend did not return the expected health response")
    except (HTTPException, OSError, ValueError) as error:
        logger.warning("%s check failed (%s): %s", endpoint, type(error).__name__, error)
        return None

    elapsed_ms = round((perf_counter() - started) * 1000, 2)
    logger.info("%s check passed in %.2f ms", endpoint, elapsed_ms)
    return elapsed_ms


def handler(_event, _context):
    import boto3

    host = urlsplit(os.environ["SITE_ORIGIN"]).hostname
    metrics = []
    results = {}

    for endpoint, path in CHECKS.items():
        elapsed_ms = check_endpoint(host, endpoint, path)
        available = elapsed_ms is not None
        results[endpoint] = available
        dimensions = [{"Name": "Endpoint", "Value": endpoint}]
        metrics.append({
            "MetricName": "Available",
            "Dimensions": dimensions,
            "Unit": "Percent",
            "Value": 100 if available else 0,
        })
        if available:
            metrics.append({
                "MetricName": "ResponseTime",
                "Dimensions": dimensions,
                "Unit": "Milliseconds",
                "Value": elapsed_ms,
            })

    metrics.append({"MetricName": "CheckCompleted", "Unit": "Count", "Value": 1})
    boto3.client("cloudwatch").put_metric_data(
        Namespace=os.environ["METRIC_NAMESPACE"],
        MetricData=metrics,
    )
    return results
