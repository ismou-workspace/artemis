import type { ChangedField, Wait, WaitAnswer } from '@ismou-workspace/artemis-contracts';
import { answerWait } from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Button,
  Caption,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  DescriptionItem,
  DescriptionList,
  ErrorAlert,
  FloatingCard,
  Inline,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { useMutation } from '@tanstack/react-query';
import { useMessages } from '../../translations';

type Confirmation = Extract<Wait, { kind: 'confirmation' }>;

type Decision = Extract<WaitAnswer, { kind: 'confirmation' }>['decision'];

/** A field's value as people read it: a text as it is, anything else as JSON. */
function shown(value: ChangedField['before'], empty: string): string {
  if (value === undefined || value === null || value === '') return empty;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export interface ChangeConfirmationProps {
  conversationId: string;
  wait: Confirmation;
  /** Floating over another app, above the assistant's composer (its dock): no card of its own. */
  floating?: boolean;
}

/**
 * A change the assistant asks to make to one of the person's entities: what it is, each field
 * before and after, and their answer (allow it, deny it, or allow every change of the rest of
 * the answer). Any page following the answer shows it; the first answer counts. In the dock it
 * floats above the composer, never closable: it goes once answered.
 */
export function ChangeConfirmation({
  conversationId,
  wait,
  floating = false,
}: ChangeConfirmationProps) {
  const t = useMessages().chat.confirmation;
  const locale = useLocale();
  const { change } = wait;
  const answer = useMutation({
    mutationFn: (decision: Decision) =>
      answerWait(conversationId, wait.id, { kind: 'confirmation', decision }),
  });
  const typeName = change.typeNames[locale] ?? change.typeNames.en ?? change.type;
  const about = [typeName, change.title, change.providerName].filter(Boolean).join(' · ');
  // Once answered, the answer goes on: the card leaves as the wait ends.
  const busy = answer.isPending || answer.isSuccess;
  const title = t.titles[change.operation];

  const details = (
    <Stack gap="sm">
      {change.fields.length > 0 && (
        <DescriptionList>
          {change.fields.map((field) => (
            <DescriptionItem key={field.name} label={field.name}>
              {change.operation === 'create'
                ? shown(field.after, t.empty)
                : `${shown(field.before, t.empty)} → ${shown(field.after, t.empty)}`}
            </DescriptionItem>
          ))}
        </DescriptionList>
      )}
      {answer.isError ? (
        <ErrorAlert title={t.failed} error={answer.error} />
      ) : (
        <Caption>{t.expires}</Caption>
      )}
    </Stack>
  );
  const decisions = (
    <Inline gap="sm" wrap>
      <Button size="sm" disabled={busy} onClick={() => answer.mutate('allow')}>
        {t.allow}
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => answer.mutate('deny')}>
        {t.deny}
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => answer.mutate('allow-all')}>
        {t.allowAll}
      </Button>
    </Inline>
  );

  if (floating) {
    return (
      <FloatingCard role="group" aria-label={title} title={about}>
        <Stack gap="sm">
          <Text strong>{title}</Text>
          {details}
          {decisions}
        </Stack>
      </FloatingCard>
    );
  }

  return (
    <Card role="group" aria-label={title}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{about}</CardDescription>
      </CardHeader>
      <CardContent>{details}</CardContent>
      <CardFooter>{decisions}</CardFooter>
    </Card>
  );
}
