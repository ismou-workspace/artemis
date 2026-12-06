import { CHAT_MODELS, type ChatModel } from '@ismou-workspace/artemis-contracts';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  SelectButton,
  SelectOptions,
  SelectValue,
} from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

export interface ModelSelectProps {
  model: ChatModel;
  onModelChange: (model: ChatModel) => void;
  /** For a form field's label. */
  id?: string;
  size?: 'sm' | 'default';
  className?: string;
}

/** Picks the Claude model that answers. */
export function ModelSelect({ model, onModelChange, id, size, className }: ModelSelectProps) {
  const t = useMessages().chat;
  const options = CHAT_MODELS.map((value) => ({ value, label: t.models[value] }));
  const chosen = options.find((option) => option.value === model);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SelectButton
          id={id}
          size={size}
          aria-label={id ? undefined : t.model}
          className={className}
        >
          {chosen && <SelectValue option={chosen} />}
        </SelectButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <SelectOptions
          value={model}
          options={options}
          onValueChange={(value) => {
            const picked = CHAT_MODELS.find((candidate) => candidate === value);
            if (picked) onModelChange(picked);
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
