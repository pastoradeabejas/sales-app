<script lang="ts">
  import { parseBackup, restoreCounts, restorePlan } from '../../../core/backup.ts';
  import { exportFiles } from '../../../core/csv.ts';
  import ConfirmSheet from '../../components/ConfirmSheet.svelte';
  import { app, backupJson, importBackup, localDate, updateSettings } from '../../data.svelte.ts';
  import { backupToRepo } from '../../sync.svelte.ts';
  import { showToast } from '../../toast.svelte.ts';

  // Export CSV, export/import JSON backup (§8.1, S11).

  function download(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCsv() {
    const files = exportFiles(
      { orders: app.orders, payments: app.payments, clients: app.clients, stock: app.stock, classes: app.products, purchases: app.purchases, suppliers: app.suppliers },
      localDate(),
    );
    for (const f of files) download(f.name, f.content, 'text/csv;charset=utf-8');
  }

  // Connected: saved to the repo's backups/ folder (D-042); demo: downloaded.
  let saving = $state(false);
  async function exportJson() {
    const now = new Date().toISOString();
    const text = backupJson(now);
    if (app.settings.demoMode) {
      download(`sales-backup-${localDate()}.json`, text, 'application/json');
    } else {
      saving = true;
      try {
        showToast(`Backup saved to ${await backupToRepo(text)}`);
      } catch (e) {
        showToast(`Backup not saved: ${(e as Error).message}`);
        return;
      } finally {
        saving = false;
      }
    }
    updateSettings({ lastBackupAt: now });
  }

  let plan = $state<ReturnType<typeof restorePlan>>([]);
  let summary = $state('');
  let confirm = $state(false);
  let error = $state('');

  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const parsed = parseBackup(await file.text());
    if (!parsed.ok) {
      error = parsed.error;
      return;
    }
    error = '';
    const all = [...app.products, ...app.clients, ...app.orders, ...app.payments, ...app.stock, ...app.recipes, ...app.suppliers, ...app.purchases, ...app.levels];
    plan = restorePlan(parsed.backup, new Map(all.map((r) => [r.id, r.updatedAt])));
    const counts = restoreCounts(plan);
    const names: [keyof typeof counts, string][] = [
      ['product', 'products'],
      ['client', 'clients'],
      ['order', 'orders'],
      ['payment', 'payments'],
      ['stock', 'stock events'],
      ['recipe', 'recipes'],
      ['supplier', 'suppliers'],
      ['purchase', 'purchases'],
      ['level', 'work levels'],
    ];
    summary = names
      .filter(([k]) => counts[k] > 0)
      .map(([k, n]) => `${counts[k]} ${n}`)
      .join(', ');
    if (!plan.length) showToast('Nothing to restore: this device already has everything in the backup');
    else confirm = true;
  }

  async function restore() {
    await importBackup(plan);
    showToast(`Restored ${summary}`);
  }

  const lastBackup = $derived(app.settings.lastBackupAt ? new Date(app.settings.lastBackupAt).toLocaleDateString() : 'never');
</script>

<section class="card stack">
  <h2>Export and backup</h2>
  <button type="button" class="btn" onclick={exportCsv}>Export CSV</button>
  <p class="hint">Orders, lines, payments, clients and stock, one file each.</p>
  <button type="button" class="btn" disabled={saving} onclick={exportJson}>{app.settings.demoMode ? 'Export JSON backup' : 'Save JSON backup to the repo'}</button>
  <p class="hint">
    {#if !app.settings.demoMode}Saved in the backups folder of the data repo; the app never deletes it.{/if}
    Last backup on this device: {lastBackup}.
  </p>
  <label class="btn">
    Import JSON backup
    <input type="file" accept="application/json,.json" class="visually-hidden" onchange={pick} />
  </label>
  <p class="hint">For restoring a device. Restored records are synced like any change.</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<ConfirmSheet bind:open={confirm} title="Restore backup?" confirmLabel="Restore" onconfirm={restore}>
  <p>Restore {summary}. Records that are newer on this device are kept.</p>
</ConfirmSheet>

<style>
  .stack {
    display: grid;
    gap: 10px;
  }
  h2 {
    margin: 0;
  }
  p {
    margin: 0;
  }
</style>
