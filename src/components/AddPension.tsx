import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useAddPension, useProviders } from '@/lib/data'
import type { CurrentRate } from '@/lib/finance'

const amount = (what: string) => z.string().trim().refine((v) => v === '' || (Number.isFinite(Number(v)) && Number(v) >= 0), `${what} must be 0 or more`)

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  owner: z.enum(['Hope', 'Vanessa']),
  provider: z.string().trim(),
  currency: z.string().trim().length(3, 'Use a 3-letter currency code'),
  value: amount('Current value').refine((v) => v !== '', 'Enter the current value (0 is fine)'),
  your_monthly: amount('Your contribution'),
  employer_monthly: amount('Employer contribution'),
  years: z.string().trim().regex(/^\d{1,2}$/, 'Whole years, 0 to 99'),
})
type FormValues = z.infer<typeof schema>

/** Adds a pension: its account, today's value and its contribution settings. */
export function AddPension({ rates, onDone }: { rates: Record<string, CurrentRate>; onDone: () => void }) {
  const add = useAddPension()
  const providers = useProviders()
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', owner: 'Hope', provider: '', currency: 'GBP', value: '', your_monthly: '', employer_monthly: '', years: '' },
  })
  const { errors } = form.formState

  return (
    <Card>
      <h2 className="mb-3 font-semibold">New pension</h2>
      <form
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={form.handleSubmit(async (v) => {
          const currency = v.currency.toUpperCase()
          const rate = rates[currency]
          if (!rate) {
            form.setError('currency', { message: `Add an FX rate for ${currency} first` })
            return
          }
          await add.mutateAsync({
            name: v.name,
            owner: v.owner,
            provider: v.provider || null,
            currency,
            value: Number(v.value),
            fx_rate_to_gbp: rate.rate.toNumber(),
            your_monthly: Number(v.your_monthly || 0),
            employer_monthly: Number(v.employer_monthly || 0),
            years_to_retirement: Number(v.years),
          })
          onDone()
        })}
      >
        <Field label="Name" error={errors.name?.message}>
          <Input placeholder="Pension - Aviva" {...form.register('name')} />
        </Field>
        <Field label="Owner">
          <Select {...form.register('owner')}>
            <option>Hope</option>
            <option>Vanessa</option>
          </Select>
        </Field>
        <Field label="Provider (optional; list is on Accounts)">
          <Select {...form.register('provider')}>
            <option value="">—</option>
            {providers.names.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </Field>
        <Field label="Currency" error={errors.currency?.message}>
          <Input maxLength={3} {...form.register('currency')} />
        </Field>
        <Field label="Current value" error={errors.value?.message}>
          <Input inputMode="decimal" {...form.register('value')} />
        </Field>
        <Field label="Your monthly contribution (£)" error={errors.your_monthly?.message}>
          <Input inputMode="decimal" {...form.register('your_monthly')} />
        </Field>
        <Field label="Employer monthly (£)" error={errors.employer_monthly?.message}>
          <Input inputMode="decimal" {...form.register('employer_monthly')} />
        </Field>
        <Field label="Years to retirement" error={errors.years?.message}>
          <Input inputMode="numeric" {...form.register('years')} />
        </Field>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
          <Button type="submit" disabled={add.isPending}>
            Add pension
          </Button>
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <ErrorNote error={add.error} />
        </div>
      </form>
    </Card>
  )
}
