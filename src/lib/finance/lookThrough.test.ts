import { describe, expect, it } from 'vitest'
import { defaultMix, lookThrough, parseMixes } from './lookThrough'

describe('asset-class look-through', () => {
  it('starts the named pensions from their funds and other holdings from their type', () => {
    expect(defaultMix({ name: 'Pension - ICG', type: 'pension' }).weights).toEqual({ Equities: 83.5, Bonds: 15.1, Cash: 1.5 })
    expect(defaultMix({ name: 'Pension - BofA', type: 'pension' }).weights).toEqual({ 'Not classified': 100 })
    expect(defaultMix({ name: 'Pension - Vanessa', type: 'pension' }).weights).toEqual({ 'Not classified': 100 })
    expect(defaultMix({ name: 'Ghana Land', type: 'other_property' }).weights).toEqual({ 'Real estate': 100 })
  })
  it('splits each value by its mix, scaled to 100', () => {
    const r = lookThrough([
      { gbp: 1001, mix: defaultMix({ name: 'Pension - ICG', type: 'pension' }) },
      { gbp: 500, mix: defaultMix({ name: 'Home', type: 'property' }) },
    ])
    expect(Object.fromEntries(r.map((x) => [x.name, x.value]))).toEqual({ Equities: 835, 'Real estate': 500, Bonds: 151, Cash: 15, 'Not classified': 0 })
  })
  it('reads typed mixes and ignores bad ones', () => {
    const mixes = parseMixes('{"a":{"fund":"X","weights":{"Equities":60,"Real estate":40,"Gold":5}},"b":{"weights":{}}}')
    expect(Object.keys(mixes)).toEqual(['a'])
    expect(mixes.a!.weights).toEqual({ Equities: 60, 'Real estate': 40 })
    expect(parseMixes('nope')).toEqual({})
  })
})
