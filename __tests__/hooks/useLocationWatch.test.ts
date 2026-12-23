import {act, renderHook} from '@testing-library/react-native'
import * as Location from 'expo-location'
import {useLocationWatch} from '../../hooks/useLocationWatch'

jest.mock('expo-location', () => ({
  watchPositionAsync: jest.fn(),
  Accuracy: {Balanced: 3},
}))

const mockWatch = Location.watchPositionAsync as jest.Mock
const OPTIONS = {accuracy: 3, timeInterval: 5000}
const position = (latitude: number) =>
  ({coords: {latitude, longitude: 23.32}}) as Location.LocationObject

function subscription() {
  return {remove: jest.fn()}
}

/** Makes the next watch start only when `start` is called, like the native module. */
function deferWatch() {
  const sub = subscription()
  let resolve!: (s: typeof sub) => void
  mockWatch.mockReturnValueOnce(new Promise((r) => (resolve = r)))
  return {sub, start: () => act(async () => resolve(sub))}
}

async function renderWatch(enabled: boolean, onLocation = jest.fn()) {
  const hook = await renderHook<
    void,
    {enabled: boolean; onLocation: (location: Location.LocationObject) => void}
  >(({enabled: on, onLocation: callback}) => useLocationWatch(on, OPTIONS, callback), {
    initialProps: {enabled, onLocation},
  })
  return {...hook, onLocation}
}

beforeEach(() => {
  jest.clearAllMocks()
  mockWatch.mockImplementation(async () => subscription())
})

describe('useLocationWatch', () => {
  it('does not watch while disabled', async () => {
    await renderWatch(false)

    expect(mockWatch).not.toHaveBeenCalled()
  })

  it('watches with the given options and reports positions', async () => {
    const {onLocation} = await renderWatch(true)

    expect(mockWatch).toHaveBeenCalledWith(OPTIONS, expect.any(Function))
    await act(async () => mockWatch.mock.calls[0][1](position(42.7)))
    expect(onLocation).toHaveBeenCalledWith(position(42.7))
  })

  it('stops watching when disabled', async () => {
    const {rerender, onLocation} = await renderWatch(true)
    const sub = await mockWatch.mock.results[0].value

    await rerender({enabled: false, onLocation})

    expect(sub.remove).toHaveBeenCalledTimes(1)
  })

  it('stops watching when unmounted', async () => {
    const {unmount} = await renderWatch(true)
    const sub = await mockWatch.mock.results[0].value

    await unmount()

    expect(sub.remove).toHaveBeenCalledTimes(1)
  })

  it('stops a watch that finishes starting after it was disabled', async () => {
    const {sub, start} = deferWatch()
    const {rerender, onLocation} = await renderWatch(true)

    await rerender({enabled: false, onLocation})
    await start()

    expect(sub.remove).toHaveBeenCalledTimes(1)
  })

  it('stops a watch that finishes starting after the screen closed', async () => {
    const {sub, start} = deferWatch()
    const {unmount} = await renderWatch(true)

    await unmount()
    await start()

    expect(sub.remove).toHaveBeenCalledTimes(1)
  })

  it('ignores positions that arrive after it stopped', async () => {
    const {rerender, onLocation} = await renderWatch(true)
    const report = mockWatch.mock.calls[0][1]

    await rerender({enabled: false, onLocation})
    await act(async () => report(position(42.7)))

    expect(onLocation).not.toHaveBeenCalled()
  })

  it('keeps one watch when it gets a new callback, and reports to the latest one', async () => {
    const {rerender} = await renderWatch(true)
    const latest = jest.fn()

    await rerender({enabled: true, onLocation: latest})
    await act(async () => mockWatch.mock.calls[0][1](position(42.7)))

    expect(mockWatch).toHaveBeenCalledTimes(1)
    expect(latest).toHaveBeenCalledWith(position(42.7))
  })

  it('logs a watch that fails to start', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockWatch.mockRejectedValueOnce(new Error('Location services off'))

    await renderWatch(true)
    await act(async () => {})

    expect(consoleError).toHaveBeenCalledWith(
      'Error starting location watch:',
      expect.objectContaining({message: 'Location services off'})
    )
    consoleError.mockRestore()
  })
})
