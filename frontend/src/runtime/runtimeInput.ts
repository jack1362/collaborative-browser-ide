export const RUNTIME_INPUT_MAX_CHARACTERS = 16_000

type PendingInput = {
  requestId: string
  resolve: (value: string) => void
}

export function createWorkerInputBridge(
  sendRequest: (requestId: string, prompt: string) => void,
) {
  let pendingInput: PendingInput | null = null

  return {
    request(requestId: string, prompt: string) {
      if (pendingInput) {
        return Promise.reject(
          new Error('The program requested another input before answering the first.'),
        )
      }

      return new Promise<string>((resolve) => {
        pendingInput = { requestId, resolve }
        sendRequest(requestId, prompt)
      })
    },

    respond(requestId: string, value: string) {
      if (!pendingInput || pendingInput.requestId !== requestId) return false

      const { resolve } = pendingInput
      pendingInput = null
      resolve(value)
      return true
    },
  }
}
