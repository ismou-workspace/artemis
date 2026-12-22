import type { Skill } from '@ismou-workspace/artemis-contracts';
import {
  useDeleteSkill,
  useSetSkillEnabled,
  useSkills,
} from '@ismou-workspace/artemis-contracts/client';
import {
  Badge,
  Button,
  EmptyState,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  ErrorAlert,
  IconMark,
  Identity,
  RowAction,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  RowListSkeleton,
} from '@ismou-workspace/ui';
import { PuzzlePieceIcon, ToggleLeftIcon, ToggleRightIcon, TrashIcon } from '@phosphor-icons/react';
import { useMessages } from '../../translations';

interface SkillRowProps {
  skill: Skill;
  toggling: boolean;
  removing: boolean;
  onToggle: () => void;
  onRemove: () => void;
}

function SkillRow({ skill, toggling, removing, onToggle, onRemove }: SkillRowProps) {
  const t = useMessages().settings.skills;
  const toggle = skill.enabled ? t.turnOff(skill.name) : t.turnOn(skill.name);
  const actions: EntityMenuAction[] = [
    {
      id: 'toggle',
      label: skill.enabled ? t.disable : t.enable,
      icon: skill.enabled ? <ToggleLeftIcon /> : <ToggleRightIcon />,
      disabled: toggling,
      onSelect: onToggle,
    },
    {
      id: 'remove',
      label: t.delete,
      icon: <TrashIcon />,
      destructive: true,
      disabled: removing,
      onSelect: onRemove,
    },
  ];

  return (
    <EntityMenu label={t.actionsFor(skill.name)} actions={actions}>
      <RowListItem>
        <RowColumns>
          <RowCell>
            <Identity
              media={
                <IconMark>
                  <PuzzlePieceIcon />
                </IconMark>
              }
              title={skill.name}
              badge={skill.enabled ? undefined : <Badge variant="subtle">{t.off}</Badge>}
              description={skill.description}
            />
          </RowCell>
        </RowColumns>
        <RowAction>
          <Button
            variant="ghost"
            size="sm"
            aria-label={toggle}
            loading={toggling || removing}
            onClick={onToggle}
          >
            {skill.enabled ? <ToggleLeftIcon /> : <ToggleRightIcon />}
            {skill.enabled ? t.disable : t.enable}
          </Button>
          <EntityMenuButton />
        </RowAction>
      </RowListItem>
    </EntityMenu>
  );
}

/** The account's own skills: Melious reads them in its new conversations while they're on. */
export function SkillList() {
  const t = useMessages().settings.skills;
  const skills = useSkills();
  const setEnabled = useSetSkillEnabled();
  const remove = useDeleteSkill();

  return (
    <>
      <ErrorAlert title={t.loadFailed} error={skills.error} />
      <ErrorAlert title={t.updateFailed} error={setEnabled.error} />
      <ErrorAlert title={t.removeFailed} error={remove.error} />
      {skills.isPending && <RowListSkeleton label={t.loading} rows={2} />}
      {skills.data?.length === 0 && (
        <EmptyState
          variant="plain"
          icon={<PuzzlePieceIcon />}
          title={t.empty}
          description={t.emptyDescription}
        />
      )}
      {skills.data && skills.data.length > 0 && (
        <RowList aria-label={t.title}>
          {skills.data.map((skill) => (
            <SkillRow
              key={skill.id}
              skill={skill}
              toggling={setEnabled.isPending && setEnabled.variables?.skillId === skill.id}
              removing={remove.isPending && remove.variables === skill.id}
              onToggle={() => setEnabled.mutate({ skillId: skill.id, enabled: !skill.enabled })}
              onRemove={() => remove.mutate(skill.id)}
            />
          ))}
        </RowList>
      )}
    </>
  );
}
