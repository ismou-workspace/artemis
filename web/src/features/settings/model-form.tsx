import type { ModelOption, ModelPrice } from '@ismou-workspace/artemis-contracts';
import { useModelSettings, useSelectModel } from '@ismou-workspace/artemis-contracts/client';
import {
  Caption,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  ErrorAlert,
  SelectButton,
  type SelectOption,
  SelectOptions,
  SettingsSection,
  Skeleton,
  Stack,
  toast,
} from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

const PROVIDER_NAMES = { melious: 'Melious', mistral: 'Mistral AI', openai: 'OpenAI' } as const;

/** A model as the select lists it: under its provider, with its prices when known. */
function optionOf(model: ModelOption, price: (price: ModelPrice) => string): SelectOption {
  return {
    value: model.ref,
    label: model.name,
    group: PROVIDER_NAMES[model.provider],
    ...(model.price && { hint: price(model.price) }),
  };
}

/**
 * The model that answers new conversations, among those the keys give (a conversation keeps the
 * model it started with). Its own prices show beside each, as its provider gives them.
 */
export function ModelForm() {
  const messages = useMessages().settings.models;
  const settings = useModelSettings();
  const select = useSelectModel();

  if (settings.isError) return <ErrorAlert title={messages.loadFailed} error={settings.error} />;
  if (!settings.data) return <Skeleton className="h-24 w-full rounded-lg" />;

  const options = settings.data.models
    .filter((model) => model.role === 'chat')
    .map((model) => optionOf(model, messages.price));
  const chosen =
    options.find((option) => option.value === settings.data.selected.chat) ?? options[0];

  return (
    <SettingsSection title={messages.title} description={messages.description}>
      <Stack gap="md">
        {chosen ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SelectButton className="self-start" disabled={select.isPending}>
                {chosen.label}
              </SelectButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <SelectOptions
                value={chosen.value}
                options={options}
                onValueChange={(chat) =>
                  select.mutate({ chat }, { onSuccess: () => toast.success(messages.saved) })
                }
              />
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Caption>{messages.none}</Caption>
        )}
        <ErrorAlert title={messages.saveFailed} error={select.error} />
      </Stack>
    </SettingsSection>
  );
}
