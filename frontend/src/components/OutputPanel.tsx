import { useState, type FormEvent } from 'react'
import type {
  RuntimeInputRequest,
  SqlResultSet,
  TestSummary,
} from '../types/execution'

type OutputPanelProps = {
  fileName: string
  output: string
  hasError: boolean
  testSummary: TestSummary | null
  sqlResults: SqlResultSet[] | null
  inputRequest: RuntimeInputRequest | null
  inputMaxLength: number
  onSubmitInput: (value: string) => void
  onClear: () => void
}

function formatSqlCell(value: string | number | null) {
  return value === null ? 'NULL' : String(value)
}

export function OutputPanel({
  fileName,
  output,
  hasError,
  testSummary,
  sqlResults,
  inputRequest,
  inputMaxLength,
  onSubmitInput,
  onClear,
}: OutputPanelProps) {
  const [inputValue, setInputValue] = useState('')
  const sqlRowCount = sqlResults?.reduce(
    (total, result) => total + result.rows.length,
    0,
  )

  const submitInput = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSubmitInput(inputValue)
    setInputValue('')
  }

  return (
    <aside className="output-pane" id="workspace-output" aria-label="Program output">
      <div className="output-header">
        <div>
          <span className="output-title">
            {testSummary ? 'Tests' : sqlResults ? 'Results' : 'Output'}
          </span>
          <span className="output-context">
            {testSummary
              ? `${testSummary.total} discovered`
              : sqlResults
                ? `${sqlRowCount} row${sqlRowCount === 1 ? '' : 's'}`
                : fileName}
          </span>
        </div>
        <button className="clear-button" type="button" onClick={onClear}>
          Clear
        </button>
      </div>
      <div className="output-body" aria-live="polite">
        {testSummary && (
          <div className="test-results">
            <div className="test-summary">
              <span className="test-stat test-stat--passed">
                {testSummary.passed} passed
              </span>
              <span className="test-stat test-stat--failed">
                {testSummary.failed + testSummary.errors} failed
              </span>
              {testSummary.skipped > 0 && (
                <span className="test-stat">
                  {testSummary.skipped} skipped
                </span>
              )}
            </div>

            <ul className="test-case-list">
              {testSummary.cases.map((testCase) => (
                <li
                  className={`test-case test-case--${testCase.status}`}
                  key={testCase.id}
                >
                  <span className="test-case-icon" aria-hidden="true">
                    {testCase.status === 'passed'
                      ? '✓'
                      : testCase.status === 'skipped'
                        ? '–'
                        : '×'}
                  </span>
                  <div>
                    <span className="test-case-name">{testCase.id}</span>
                    {testCase.details && (
                      <details>
                        <summary>View failure</summary>
                        <pre>{testCase.details}</pre>
                      </details>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {sqlResults && sqlResults.length > 0 && (
          <div className="sql-results">
            {sqlResults.map((result, resultIndex) => (
              <section className="sql-result" key={resultIndex}>
                {sqlResults.length > 1 && (
                  <div className="sql-result-label">
                    Result {resultIndex + 1}
                  </div>
                )}
                <div className="sql-table-scroll">
                  <table className="sql-table">
                    <thead>
                      <tr>
                        {result.columns.map((column, columnIndex) => (
                          <th key={`${column}-${columnIndex}`}>{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.rows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {row.map((cell, columnIndex) => (
                            <td
                              className={cell === null ? 'sql-cell--null' : ''}
                              key={columnIndex}
                            >
                              {formatSqlCell(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}

        {inputRequest && (
          <form className="runtime-input" onSubmit={submitInput}>
            <label htmlFor="runtime-stdin">
              {inputRequest.prompt || 'Program input'}
            </label>
            <div className="runtime-input-row">
              <span aria-hidden="true">›</span>
              <input
                autoFocus
                id="runtime-stdin"
                type="text"
                value={inputValue}
                maxLength={inputMaxLength}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setInputValue(event.target.value)}
              />
              <button type="submit">Send</button>
            </div>
          </form>
        )}

        <pre
          className={`output-content ${hasError ? 'output-content--error' : ''}`}
        >
          {output}
        </pre>
      </div>
    </aside>
  )
}
