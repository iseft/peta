import { z } from 'zod';

export const budgetClassSchema = z.enum(['NEED', 'WANT', 'SAVING']);
export type BudgetClass = z.infer<typeof budgetClassSchema>;

export const categoryKindSchema = z.enum(['INCOME', 'EXPENSE']);
export type CategoryKind = z.infer<typeof categoryKindSchema>;

export const subcategoryNameSchema = z.string().trim().min(1).max(60);
