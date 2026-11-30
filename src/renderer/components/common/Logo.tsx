import logo from '../../assets/logo.png';

export function Logo({ className = 'h-[18px]' }: { className?: string }) {
  return (
    <img
      src={logo}
      alt="KairoOs"
      draggable={false}
      className={`w-auto select-none ${className}`}
    />
  );
}
