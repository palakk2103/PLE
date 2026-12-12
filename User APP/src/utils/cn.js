import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Same helper as the web's `modules/user/utils/cn`. */
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
