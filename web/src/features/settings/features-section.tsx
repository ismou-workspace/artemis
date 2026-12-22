import {
  type Feature,
  FeatureProviderSchema,
  type FeatureSetting,
  type ModelOption,
  type ModelPrice,
  ReasoningChoiceSchema,
} from '@ismou-workspace/artemis-contracts';
import {
  useFeatures,
  useModelSettings,
  useSelectFeature,
  useSelectModel,
} from '@ismou-workspace/artemis-contracts/client';
import {
  Caption,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  ErrorAlert,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  SelectButton,
  type SelectOption,
  SelectOptions,
  SettingsSection,
  Skeleton,
  Stack,
  Text,
  toast,
} from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

/** A feature, what it is, and the choice of who does it. */
function FeatureRow({
  feature,
  value,
  options,
  disabled,
  onChange,
}: {
  feature: 'chat' | 'reasoning' | Feature;
  value: string | undefined;
  options: SelectOption[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const t = useMessages().settings.features;
  const chosen = options.find((option) => option.value === value) ?? options[0];
  return (
    <RowListItem>
      <RowColumns>
        <RowCell>
          <Stack gap="xs">
            <Text strong>{t.names[feature]}</Text>
            <Caption>{t.descriptions[feature]}</Caption>
          </Stack>
        </RowCell>
        <RowCell size="content">
          {chosen ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SelectButton
                  disabled={disabled}
                  aria-label={`${t.names[feature]}: ${chosen.label}`}
                >
                  {chosen.label}
                </SelectButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <SelectOptions value={chosen.value} options={options} onValueChange={onChange} />
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Caption>{t.none}</Caption>
          )}
        </RowCell>
      </RowColumns>
    </RowListItem>
  );
}

/**
 * Who does what, among the providers set up: the model that answers new conversations (a
 * conversation keeps the one it started with), and the provider of each other feature.
 */
export function FeaturesSection() {
  const t = useMessages().settings.features;
  const providerNames = useMessages().settings.providers.names;
  const models = useModelSettings();
  const features = useFeatures();
  const selectModel = useSelectModel();
  const selectFeature = useSelectFeature();
  const saved = () => toast.success(t.saved);

  const optionOf = (model: ModelOption): SelectOption => ({
    value: model.ref,
    label: model.name,
    group: providerNames[model.provider],
    ...(model.price && { hint: t.price(model.price as ModelPrice) }),
  });

  function providersOf({ providers }: FeatureSetting): SelectOption[] {
    return providers.map((provider) => ({
      value: provider,
      label: provider === 'builtin' ? t.builtin : providerNames[provider],
    }));
  }

  const chatModels = models.data?.models.filter((model) => model.role === 'chat') ?? [];
  // The model of new conversations: the one chosen, else the first.
  const chat =
    chatModels.find((model) => model.ref === models.data?.selected.chat) ?? chatModels[0];

  const error = models.error ?? features.error;
  return (
    <SettingsSection title={t.title} description={t.description}>
      {error ? (
        <ErrorAlert title={t.loadFailed} error={error} />
      ) : !models.data || !features.data ? (
        <Skeleton className="h-48 w-full rounded-lg" />
      ) : (
        <RowList>
          <FeatureRow
            feature="chat"
            value={chat?.ref}
            options={chatModels.map(optionOf)}
            disabled={selectModel.isPending}
            onChange={(chat) => selectModel.mutate({ chat }, { onSuccess: saved })}
          />
          {chat && (
            <FeatureRow
              feature="reasoning"
              value={chat.reasoning}
              options={chat.reasoningChoices.map((choice) => ({
                value: choice,
                label: t.levels[choice],
              }))}
              disabled={selectModel.isPending}
              onChange={(value) =>
                selectModel.mutate(
                  { reasoning: { ref: chat.ref, level: ReasoningChoiceSchema.parse(value) } },
                  { onSuccess: saved },
                )
              }
            />
          )}
          {features.data.map((setting) => (
            <FeatureRow
              key={setting.feature}
              feature={setting.feature}
              value={setting.selected ?? undefined}
              options={providersOf(setting)}
              disabled={selectFeature.isPending}
              onChange={(value) =>
                selectFeature.mutate(
                  { feature: setting.feature, provider: FeatureProviderSchema.parse(value) },
                  { onSuccess: saved },
                )
              }
            />
          ))}
        </RowList>
      )}
      <ErrorAlert title={t.saveFailed} error={selectModel.error ?? selectFeature.error} />
    </SettingsSection>
  );
}
