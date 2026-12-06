import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchMemoryFile,
  fetchMemoryFiles,
  forgetAllMemories,
  forgetMemoryFile,
  writeMemoryFile,
} from '../../api/memories.api';

const MEMORY_QUERY_KEY = ['memory-files'] as const;

/** The files of what Artemis remembers about the account. */
export function useMemoryFiles() {
  return useQuery({
    queryKey: MEMORY_QUERY_KEY,
    queryFn: ({ signal }) => fetchMemoryFiles(signal),
  });
}

/** One file of memory, with its content: loaded once it is opened. */
export function useMemoryFile(fileId: string | undefined) {
  return useQuery({
    queryKey: [...MEMORY_QUERY_KEY, fileId],
    queryFn: ({ signal }) => fetchMemoryFile(fileId ?? '', signal),
    enabled: fileId !== undefined,
  });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: MEMORY_QUERY_KEY });
}

export function useWriteMemoryFile() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ fileId, content }: { fileId: string; content: string }) =>
      writeMemoryFile(fileId, content),
    onSuccess: refresh,
  });
}

export function useForgetMemoryFile() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: forgetMemoryFile, onSuccess: refresh });
}

export function useForgetAllMemories() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: forgetAllMemories, onSuccess: refresh });
}
