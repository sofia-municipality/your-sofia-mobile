import {z} from 'zod'
import type {WasteContainer} from '../../types/wasteContainer'
import {latitudeSchema, longitudeSchema} from '../coordinates'

export const wasteContainerFormSchema = z.object({
  publicNumber: z.string().min(1, 'newCityObject.publicNumberRequired'),
  wasteType: z.enum([
    'general',
    'recyclables',
    'organic',
    'glass',
    'paper',
    'plastic',
    'metal',
    'trashCan',
    'bulky-waste-zones',
  ]),
  capacityVolume: z
    .number({error: 'newCityObject.capacityRequired'})
    .min(0.1, 'newCityObject.capacityRequired'),
  capacitySize: z.enum(['tiny', 'small', 'standard', 'big', 'industrial']),
  binCount: z
    .number({error: 'newCityObject.binCountMin'})
    .min(1, 'newCityObject.binCountMin')
    .optional(),
  location: z.object({
    latitude: latitudeSchema,
    longitude: longitudeSchema,
    address: z.string().optional(),
  }),
  notes: z.string().optional(),
})

export type WasteContainerFormData = z.infer<typeof wasteContainerFormSchema>

export interface WasteContainerFormProps {
  container?: WasteContainer
  /** Prefills the location fields of a new container (e.g. from GPS) until the user edits them. */
  initialLocation?: {latitude: number; longitude: number} | null
  onSubmit: (data: WasteContainerFormData) => Promise<void>
  onCancel: () => void
  isSubmitting?: boolean
  isEditing?: boolean
  canEdit?: boolean
}
