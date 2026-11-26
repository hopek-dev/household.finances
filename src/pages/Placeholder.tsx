import { Card } from '@/components/ui/card'

export function Placeholder({ title, phase }: { title: string; phase: number }) {
  return (
    <Card>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-slate-600">Arrives in phase {phase}.</p>
    </Card>
  )
}
