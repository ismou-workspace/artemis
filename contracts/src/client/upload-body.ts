/**
 * A file as a client sends it in a form: a web page's `File` (a `Blob`), or a file of the device
 * as React Native's `FormData` takes it (its address, name and type).
 */
export type UploadBody = Blob | { uri: string; name: string; type: string };

/** Adds the file to the form, as the runtime sends it. */
export function appendFile(form: FormData, field: string, body: UploadBody): void {
  // React Native's `FormData` takes `{ uri, name, type }` where the web takes a `Blob`.
  form.append(field, body as Blob);
}
