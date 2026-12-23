import {renderHook} from '@testing-library/react-native'
import {useLatestRequest} from '../../hooks/useLatestRequest'

describe('useLatestRequest', () => {
  it('treats a request as the latest until another one starts', async () => {
    const {result} = await renderHook(() => useLatestRequest())

    const first = result.current()
    expect(first()).toBe(true)

    const second = result.current()
    expect(first()).toBe(false)
    expect(second()).toBe(true)
  })

  it('keeps the same start function across renders', async () => {
    const {result, rerender} = await renderHook(() => useLatestRequest())
    const start = result.current

    await rerender({})

    expect(result.current).toBe(start)
  })
})
