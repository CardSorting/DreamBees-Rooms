/** Customer receipt projection. Unknown database fields stay private. */
export function generationReceipt(row: Record<string, unknown>) {
  const status = ['running', 'succeeded', 'failed', 'unknown'].includes(String(row.status)) ? row.status : 'unknown';
  return {
    id: row.id, user_id: row.user_id, room_id: row.room_id,
    prompt: row.prompt, parent_id: row.parent_id ?? null, status,
    created_at: row.created_at, claimed_at: row.claimed_at ?? null,
    completed_at: row.completed_at ?? null,
    ...(typeof row.artwork_id === 'string' ? { artwork_id: row.artwork_id } : {}),
    ...(status === 'unknown' ? { error: 'The image result could not be confirmed. Check its status before creating again.' }
      : status === 'failed' ? { error: 'This image request did not complete.' } : {}),
  };
}
