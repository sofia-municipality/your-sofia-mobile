import {act, renderHook} from '@testing-library/react-native'
import {useRefreshOnFocus} from '../../hooks/useRefreshOnFocus'

const mockFocusListeners = new Set<() => void>()

// Mirrors expo-router: the effect runs while the screen is focused, again whenever the
// callback changes, and again on every later focus event.
jest.mock('expo-router', () => {
  const {useEffect} = require('react')
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      useEffect(() => {
        let cleanup = effect()
        const onFocus = () => {
          if (typeof cleanup === 'function') cleanup()
          cleanup = effect()
        }
        mockFocusListeners.add(onFocus)
        return () => {
          mockFocusListeners.delete(onFocus)
          if (typeof cleanup === 'function') cleanup()
        }
      }, [effect])
    },
  }
})

const refocus = () =>
  act(async () => {
    mockFocusListeners.forEach((listener) => listener())
  })

beforeEach(() => {
  mockFocusListeners.clear()
})

describe('useRefreshOnFocus', () => {
  it('does not refresh on the first focus', async () => {
    const refresh = jest.fn()

    await renderHook(() => useRefreshOnFocus(refresh))

    expect(refresh).not.toHaveBeenCalled()
  })

  it('refreshes each time the screen comes back into focus', async () => {
    const refresh = jest.fn()
    await renderHook(() => useRefreshOnFocus(refresh))

    await refocus()
    await refocus()

    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('does not refresh when it gets a new refresh function', async () => {
    const {rerender} = await renderHook<void, {refresh: () => void}>(
      ({refresh}) => useRefreshOnFocus(refresh),
      {
        initialProps: {refresh: jest.fn()},
      }
    )
    const next = jest.fn()

    await rerender({refresh: next})

    expect(next).not.toHaveBeenCalled()
  })

  it('calls the latest refresh function on focus', async () => {
    const first = jest.fn()
    const {rerender} = await renderHook<void, {refresh: () => void}>(
      ({refresh}) => useRefreshOnFocus(refresh),
      {
        initialProps: {refresh: first},
      }
    )
    const latest = jest.fn()
    await rerender({refresh: latest})

    await refocus()

    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledTimes(1)
  })
})
