import React, {useState} from 'react'
import {TextInput, type TextInputProps} from 'react-native'

export type NumberInputProps = Omit<TextInputProps, 'value' | 'defaultValue' | 'onChangeText'> & {
  value: number | null | undefined
  onChangeValue: (value: number | undefined) => void
}

/**
 * Empty text means "no value". Text that isn't a number becomes NaN, so the form's schema rejects
 * it. A comma is accepted as the decimal separator, as the Bulgarian keyboard types one.
 */
export function parseNumberInput(text: string): number | undefined {
  const normalized = text.trim().replace(',', '.')
  return normalized === '' ? undefined : Number(normalized)
}

function formatNumber(value: number | null | undefined): string {
  return value == null || Number.isNaN(value) ? '' : String(value)
}

/**
 * A text input bound to a number. It keeps the text as typed, so partial input such as "2." or a
 * cleared field isn't overwritten by the parsed number, and reports the parsed value on each change.
 */
export function NumberInput({
  value,
  onChangeValue,
  keyboardType = 'decimal-pad',
  ...props
}: NumberInputProps) {
  const [text, setText] = useState(() => formatNumber(value))
  const [prevValue, setPrevValue] = useState(value)

  // The value was changed from outside (e.g. by GPS or a form reset): show it, unless the current
  // text already means that value.
  if (!Object.is(value, prevValue)) {
    setPrevValue(value)
    if (!Object.is(value ?? undefined, parseNumberInput(text))) {
      setText(formatNumber(value))
    }
  }

  return (
    <TextInput
      {...props}
      keyboardType={keyboardType}
      value={text}
      onChangeText={(nextText) => {
        setText(nextText)
        onChangeValue(parseNumberInput(nextText))
      }}
    />
  )
}
