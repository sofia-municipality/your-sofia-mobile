import {useEffect, useRef} from 'react'
import * as Location from 'expo-location'

/**
 * Watches the device position while `enabled` is true. The caller must have location permission
 * before enabling it.
 *
 * The watch is removed when `enabled` turns false or the screen unmounts, also when that happens
 * while `watchPositionAsync` is still starting. `options` and `onLocation` are read when needed, so
 * passing new ones doesn't restart the watch; `options` only applies to the next watch started.
 */
export function useLocationWatch(
  enabled: boolean,
  options: Location.LocationOptions,
  onLocation: (location: Location.LocationObject) => void
) {
  const optionsRef = useRef(options)
  const onLocationRef = useRef(onLocation)

  useEffect(() => {
    optionsRef.current = options
    onLocationRef.current = onLocation
  })

  useEffect(() => {
    if (!enabled) return

    let stopped = false
    let subscription: Location.LocationSubscription | undefined

    Location.watchPositionAsync(optionsRef.current, (location) => {
      if (!stopped) onLocationRef.current(location)
    })
      .then((started) => {
        if (stopped) {
          started.remove()
        } else {
          subscription = started
        }
      })
      .catch((error) => console.error('Error starting location watch:', error))

    return () => {
      stopped = true
      subscription?.remove()
    }
  }, [enabled])
}
