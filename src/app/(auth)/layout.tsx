import { appConfig } from "@/lib/config";
import { Logo } from "@/components/layout/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-brand-950 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_30%,rgba(251,180,36,0.25),transparent_50%),radial-gradient(circle_at_20%_80%,rgba(35,168,141,0.35),transparent_50%)]" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <Logo light />
          <div>
            <p className="text-3xl font-bold leading-snug text-white">&ldquo;Menuntut ilmu adalah cahaya yang menerangi jalan kehidupan.&rdquo;</p>
            <p className="mt-4 text-brand-200">{appConfig.tagline}</p>
          </div>
          <p className="text-xs text-brand-300">© {new Date().getFullYear()} {appConfig.name}</p>
        </div>
      </div>
      <div className="flex items-center justify-center bg-white px-4 py-12 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
