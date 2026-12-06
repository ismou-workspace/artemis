import { EFFORTS, type Effort } from '@ismou-workspace/artemis-contracts';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  SelectButton,
  SelectOptions,
  SelectValue,
} from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

export interface EffortSelectProps {
  effort: Effort;
  onEffortChange: (effort: Effort) => void;
  /** For a form field's label. */
  id?: string;
  size?: 'sm' | 'default';
  className?: string;
}

/** Picks how much Claude thinks before it answers: Auto (Artemis picks), low, medium or high. */
export function EffortSelect({ effort, onEffortChange, id, size, className }: EffortSelectProps) {
  const t = useMessages().chat.efforts;
  const options = EFFORTS.map((value) => ({
    value,
    label: t.names[value],
    hint: t.hints[value],
  }));
  const chosen = options.find((option) => option.value === effort);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SelectButton
          id={id}
          size={size}
          aria-label={id ? undefined : t.label}
          className={className}
        >
          {chosen && <SelectValue option={chosen} />}
        </SelectButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <SelectOptions
          value={effort}
          options={options}
          onValueChange={(value) => {
            const picked = EFFORTS.find((candidate) => candidate === value);
            if (picked) onEffortChange(picked);
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
