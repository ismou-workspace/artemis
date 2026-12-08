import {
  MAX_PROJECT_INSTRUCTIONS_LENGTH,
  MAX_PROJECT_NAME_LENGTH,
  PROJECT_COLORS,
  type Project,
  type ProjectColor,
  ProjectInputSchema,
} from '@ismou-workspace/artemis-contracts';
import { useSaveProject } from '@ismou-workspace/artemis-contracts/client';
import {
  Button,
  ColorDot,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  FormField,
  Input,
  SegmentedControl,
  Stack,
  Textarea,
} from '@ismou-workspace/ui';
import { parseForm } from '@ismou-workspace/web-kit';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';

interface ProjectFormProps {
  project?: Project;
  onSaved: (project: Project) => void;
}

function ProjectForm({ project, onSaved }: ProjectFormProps) {
  const { common, projects } = useMessages();
  const t = projects.form;
  const save = useSaveProject();
  const colorOptions = PROJECT_COLORS.map((option) => ({
    value: option,
    label: t.colors[option],
    icon: <ColorDot color={option} />,
  }));
  const [name, setName] = useState(project?.name ?? '');
  const [color, setColor] = useState<ProjectColor>(project?.color ?? 'blue');
  const [instructions, setInstructions] = useState(project?.instructions ?? '');
  const [errors, setErrors] = useState<{ name?: string; instructions?: string }>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseForm(
      ProjectInputSchema,
      { name, color, instructions },
      {
        name: t.invalidName(MAX_PROJECT_NAME_LENGTH),
        instructions: t.instructionsTooLong(MAX_PROJECT_INSTRUCTIONS_LENGTH),
      },
    );
    if (!result.success) {
      setErrors(result.fieldErrors);
      return;
    }
    setErrors({});
    save.mutate({ project, input: result.data }, { onSuccess: onSaved });
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <DialogHeader>
          <DialogTitle>{project ? t.editTitle : t.createTitle}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        <FormField label={t.name} htmlFor="project-name" error={errors.name}>
          <Input
            id="project-name"
            value={name}
            onChange={(change) => setName(change.target.value)}
            autoComplete="off"
            autoFocus
          />
        </FormField>
        <FormField label={t.color} htmlFor="project-color">
          <SegmentedControl<ProjectColor>
            id="project-color"
            label={t.color}
            value={color}
            onValueChange={setColor}
            options={colorOptions}
            iconOnly
          />
        </FormField>
        <FormField
          label={t.instructions}
          htmlFor="project-instructions"
          hint={t.instructionsHint}
          error={errors.instructions}
        >
          <Textarea
            id="project-instructions"
            rows={5}
            value={instructions}
            aria-invalid={errors.instructions ? true : undefined}
            placeholder={t.instructionsPlaceholder}
            onChange={(change) => setInstructions(change.target.value)}
          />
        </FormField>
        <ErrorAlert title={t.failed} error={save.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{common.cancel}</Button>
          </DialogClose>
          <Button type="submit" loading={save.isPending}>
            {project ? common.save : common.create}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

export interface ProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The project to change; without one, the dialog creates a project. */
  project?: Project;
  /** Called with the project once saved. */
  onSaved?: (project: Project) => void;
}

/** Creates a project, or changes its name, colour and instructions. */
export function ProjectDialog({ open, onOpenChange, project, onSaved }: ProjectDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Remounted on every opening, so it always starts from the project as it is. */}
        <ProjectForm
          project={project}
          onSaved={(saved) => {
            onOpenChange(false);
            onSaved?.(saved);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
