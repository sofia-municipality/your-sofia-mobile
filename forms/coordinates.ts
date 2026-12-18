import {z} from 'zod'

export const latitudeSchema = z
  .number({error: 'newCityObject.latitudeInvalid'})
  .min(-90, 'newCityObject.latitudeInvalid')
  .max(90, 'newCityObject.latitudeInvalid')

export const longitudeSchema = z
  .number({error: 'newCityObject.longitudeInvalid'})
  .min(-180, 'newCityObject.longitudeInvalid')
  .max(180, 'newCityObject.longitudeInvalid')
