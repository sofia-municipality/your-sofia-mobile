import React from 'react'
import {fireEvent, render, screen, userEvent} from '@testing-library/react-native'
import {NumberInput, parseNumberInput} from '../../components/NumberInput'

describe('parseNumberInput', () => {
  it.each([
    ['42.7', 42.7],
    ['42,7', 42.7],
    [' 3 ', 3],
    ['-0.5', -0.5],
    ['2.', 2],
  ])('parses %p as %p', (text, expected) => {
    expect(parseNumberInput(text)).toBe(expected)
  })

  it.each(['', '   '])('treats %p as no value', (text) => {
    expect(parseNumberInput(text)).toBeUndefined()
  })

  it.each(['abc', '-', '.', '1.2.3'])('turns %p into NaN', (text) => {
    expect(parseNumberInput(text)).toBeNaN()
  })
})

describe('NumberInput', () => {
  async function renderInput(value: number | undefined) {
    const onChangeValue = jest.fn()
    const element = (v: number | undefined) => (
      <NumberInput testID="number" value={v} onChangeValue={onChangeValue} />
    )
    await render(element(value))
    return {onChangeValue, rerender: (v: number | undefined) => screen.rerender(element(v))}
  }

  it('shows the value and defaults to a decimal keyboard', async () => {
    await renderInput(1.5)

    expect(screen.getByTestId('number')).toHaveDisplayValue('1.5')
    expect(screen.getByTestId('number').props.keyboardType).toBe('decimal-pad')
  })

  it('keeps partial text while reporting the parsed number', async () => {
    const user = userEvent.setup()
    const {onChangeValue, rerender} = await renderInput(undefined)

    await user.type(screen.getByTestId('number'), '2.')
    await rerender(2)

    expect(screen.getByTestId('number')).toHaveDisplayValue('2.')
    expect(onChangeValue).toHaveBeenLastCalledWith(2)
  })

  it('reports a cleared field as no value', async () => {
    const {onChangeValue} = await renderInput(4)

    await fireEvent.changeText(screen.getByTestId('number'), '')

    expect(onChangeValue).toHaveBeenLastCalledWith(undefined)
    expect(screen.getByTestId('number')).toHaveDisplayValue('')
  })

  it('shows a value changed from outside', async () => {
    const {rerender} = await renderInput(42.65)

    await rerender(42.7)

    expect(screen.getByTestId('number')).toHaveDisplayValue('42.7')
  })
})
