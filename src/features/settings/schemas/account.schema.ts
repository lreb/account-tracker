import { z } from 'zod'
import { vm } from '@/lib/validation-messages'

export const accountSchema = z.object({
  name: z.string().min(1, vm.nameRequired).max(50),
  type: z.enum(['asset', 'liability']),
  subtype: z.string().optional().default(''),
  currency: z.string().min(3, vm.currencyRequired).max(3),
  hidden: z.boolean().default(false),
  cancelled: z.boolean().default(false),
  openingBalance: z
    .string()
    .refine((v) => !isNaN(parseFloat(v)), vm.mustBeNumber)
    .default('0'),
  creditLimit: z.string().optional().default(''),
  statementClosingDay: z.string().optional().default(''),
  paymentDueDay: z.string().optional().default(''),
}).superRefine((data, ctx) => {
  if (data.type !== 'liability' || data.subtype !== 'credit-card') return

  const checks = [
    ['creditLimit', data.creditLimit, 0, 1_000_000_000],
    ['statementClosingDay', data.statementClosingDay, 1, 31],
    ['paymentDueDay', data.paymentDueDay, 1, 31],
  ] as const

  for (const [path, value, min, max] of checks) {
    const parsed = Number(value)
    if (!value || !Number.isInteger(parsed) || parsed < min || parsed > max) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message: 'validation.mustBePositive' })
    }
  }
})

export type AccountFormValues = z.infer<typeof accountSchema>
