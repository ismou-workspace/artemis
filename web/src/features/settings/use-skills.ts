import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteSkill, fetchSkills, setSkillEnabled, uploadSkill } from '../../api/skills.api';

const SKILLS_QUERY_KEY = ['skills'] as const;

/** The account's own skills, by name. */
export function useSkills() {
  return useQuery({ queryKey: SKILLS_QUERY_KEY, queryFn: ({ signal }) => fetchSkills(signal) });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: SKILLS_QUERY_KEY });
}

export function useUploadSkill() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: uploadSkill, onSuccess: refresh });
}

export function useSetSkillEnabled() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ skillId, enabled }: { skillId: string; enabled: boolean }) =>
      setSkillEnabled(skillId, enabled),
    onSuccess: refresh,
  });
}

export function useDeleteSkill() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: deleteSkill, onSuccess: refresh });
}
