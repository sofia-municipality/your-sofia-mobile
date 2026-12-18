import {z} from 'zod'
import {latitudeSchema, longitudeSchema} from '../coordinates'

export const drinkingFountainFormSchema = z.object({
  address: z.string().min(1, 'newCityObject.addressRequired'),
  isActive: z.boolean(),
  location: z.object({
    latitude: latitudeSchema,
    longitude: longitudeSchema,
  }),
  // Payload row ids of the optional lookup relationships
  district: z.union([z.number(), z.string()]).optional(),
  source: z.number().optional(),
  status: z.number().optional(),
})

export type DrinkingFountainFormData = z.infer<typeof drinkingFountainFormSchema>

export interface DrinkingFountainFormProps {
  /** Prefills the location fields (e.g. from GPS) until the user edits them. */
  initialLocation?: {latitude: number; longitude: number} | null
  onSubmit: (data: DrinkingFountainFormData) => Promise<void>
  onCancel: () => void
  isSubmitting?: boolean
}
