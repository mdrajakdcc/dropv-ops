import { formatUsPhoneDisplay, isValidUsMobile, isValidUsPhone } from '@dropv-ops/shared';

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  placeholder?: string;
  id?: string;
  'aria-label'?: string;
  /** Staff WhatsApp — reject landlines */
  mobileOnly?: boolean;
};

/**
 * US phone input — formats to "(555) 123-4567" on blur when valid.
 * Parent should still send normalizeUsPhone() / normalizeUsMobile() to the API (E.164).
 */
export function PhoneInput({
  value,
  onChange,
  disabled,
  required,
  className,
  placeholder = '(555) 123-4567',
  id,
  'aria-label': ariaLabel,
  mobileOnly,
}: Props) {
  const isValid = mobileOnly ? isValidUsMobile : isValidUsPhone;

  return (
    <input
      id={id}
      className={className}
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      required={required}
      disabled={disabled}
      value={value}
      aria-label={ariaLabel || 'Phone number'}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => {
        const next = value.trim();
        if (!next) return;
        if (isValid(next)) {
          onChange(formatUsPhoneDisplay(next));
        }
      }}
    />
  );
}
