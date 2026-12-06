import {
  Button,
  EmptyState,
  ErrorAlert,
  Panel,
  Skeleton,
  Stack,
  usePageTitle,
} from '@ismou-workspace/ui';
import { FolderSimpleIcon } from '@phosphor-icons/react';
import { Link, useParams } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../app.paths';
import { ChatIntro } from '../features/chat/chat-intro';
import { ConversationChat } from '../features/chat/conversation-chat';
import { useConversations } from '../features/conversations/use-conversations';
import { ProjectConversations } from '../features/projects/project-conversations';
import { ProjectFiles } from '../features/projects/project-files';
import { useProjects } from '../features/projects/use-projects';
import { useCapabilities } from '../features/settings/use-capabilities';
import { useMessages } from '../translations';

function ProjectContent({ projectId }: { projectId: string }) {
  const t = useMessages().projects;
  const projects = useProjects();
  const conversations = useConversations().data ?? [];
  const canSend = useCapabilities().data?.assistant ?? true;
  const project = projects.data?.find((found) => found.id === projectId);
  usePageTitle(project?.name);

  if (projects.isError) {
    return (
      <Stack className="p-(--frame-gutter)">
        <ErrorAlert title={t.loadFailed} error={projects.error} />
      </Stack>
    );
  }
  if (!projects.data) {
    return (
      <Stack gap="lg" align="center" className="mx-auto w-full max-w-3xl p-(--frame-gutter)">
        <Skeleton className="size-24 rounded-full" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </Stack>
    );
  }
  if (!project) {
    return (
      <EmptyState
        variant="plain"
        className="h-full"
        icon={<FolderSimpleIcon />}
        title={t.notFound}
        description={t.notFoundDescription}
        action={
          <Button asChild variant="outline">
            <Link to={ARTEMIS_WEB_PATHS.home}>{t.startNew}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <ConversationChat
      canSend={canSend}
      projectId={project.id}
      intro={<ChatIntro canSend={canSend} project={project} />}
      introFooter={
        <Stack gap="lg">
          <ProjectConversations
            conversations={conversations.filter(
              (conversation) => conversation.projectId === project.id,
            )}
          />
          <ProjectFiles projectId={project.id} />
        </Stack>
      }
    />
  );
}

/** A project: a new conversation in it, over its conversations and its files. */
export function ProjectPage() {
  const { projectId = '' } = useParams();
  return (
    <Panel className="flex-1">
      {/* Another project starts afresh: its composer, its attachments. */}
      <ProjectContent key={projectId} projectId={projectId} />
    </Panel>
  );
}
