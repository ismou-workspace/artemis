import { MAX_SKILL_BYTES, MAX_SKILLS } from '@ismou-workspace/artemis-contracts';
import {
  useCapabilities,
  useSkills,
  useUploadSkill,
} from '@ismou-workspace/artemis-contracts/client';
import {
  Alert,
  AlertTitle,
  Button,
  Caption,
  ErrorAlert,
  SettingsSection,
  Stack,
  useFilePicker,
} from '@ismou-workspace/ui';
import { UploadSimpleIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../app.paths';
import { SkillList } from '../features/settings/skill-list';
import { useMessages } from '../translations';

/** The settings' skills tab: the skills on the account's computer, added, turned off and on, removed. */
export function SkillsSettingsPage() {
  const t = useMessages().settings.skills;
  const computer = useCapabilities().data?.sandbox;
  const skills = useSkills();
  const upload = useUploadSkill();
  const [tooLarge, setTooLarge] = useState(false);
  const picker = useFilePicker({
    onPick: ([picked]) => {
      if (!picked) return;
      const large = picked.file.size > MAX_SKILL_BYTES;
      setTooLarge(large);
      if (!large) upload.mutate(picked.file);
    },
  });
  const full = (skills.data?.length ?? 0) >= MAX_SKILLS;

  // Without computers there are no skills.
  if (computer === false) return <Navigate to={ARTEMIS_WEB_PATHS.dangerSettings} replace />;
  return (
    <SettingsSection title={t.title} description={t.description}>
      <SkillList />
      {tooLarge && (
        <Alert variant="danger">
          <WarningCircleIcon />
          <AlertTitle>{t.tooLarge(MAX_SKILL_BYTES / 1024 / 1024)}</AlertTitle>
        </Alert>
      )}
      <ErrorAlert title={t.uploadFailed} error={upload.error} />
      <Stack gap="xs">
        <Button
          variant="outline"
          className="self-start"
          loading={upload.isPending}
          disabled={!skills.data || full}
          onClick={picker.open}
        >
          <UploadSimpleIcon />
          {t.add}
        </Button>
        {picker.input}
        <Caption>{full ? t.full(MAX_SKILLS) : t.addHint}</Caption>
      </Stack>
    </SettingsSection>
  );
}
