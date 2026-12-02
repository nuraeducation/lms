import "server-only";
import { revalidatePath } from "next/cache";

/** Segarkan seluruh tampilan setelah mutasi data (seluruh halaman aplikasi bersifat dinamis). */
export function refreshAll() {
  revalidatePath("/", "layout");
}
