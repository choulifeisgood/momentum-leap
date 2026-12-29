// Client-safe input schemas shared by the web server functions and the phone API.
import { z } from "zod";

export const Tz = z.string().min(1).max(64);
export const Uuid = z.string().uuid();

export const EditInput = z.object({
  title: z.string().trim().min(1).max(200),
  why: z.string().max(400).optional(),
  minutes: z.number().optional(),
  startLocal: z.string().max(20).nullable().optional(),
  date: z.string().max(10).optional(),
  deadline: z.string().max(10).nullable().optional(),
  success_metric: z.string().max(300).optional(),
});
