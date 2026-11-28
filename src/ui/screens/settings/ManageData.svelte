<script lang="ts">
  import { DATA_TYPES, deleteWarnings } from '../../../core/manageData.ts';
  import type { StoreName } from '../../../store/backend.ts';
  import ConfirmSheet from '../../components/ConfirmSheet.svelte';
  import { app, backupJson } from '../../data.svelte.ts';
  import { deleteChosen } from '../../sync.svelte.ts';
  import { showToast } from '../../toast.svelte.ts';

  // Settings › Manage data (D-042): delete whole data types, after a backup to the repo's backups/ folder.
  let chosen = $state<StoreName[]>([]);
  let open = $state(false);
  let typed = $state('');

  const demo = $derived(app.settings.demoMode);
  const counts = $derived(Object.fromEntries(DATA_TYPES.map((d) => [d.store, app[d.store].length])) as Record<StoreName, number>);
  const warnings = $derived(deleteWarnings(chosen, counts));
  const total = $derived(chosen.reduce((n, s) => n + counts[s], 0));
  const names = $derived(DATA_TYPES.filter((d) => chosen.includes(d.store)).map((d) => d.label.toLowerCase()).join(', '));

  function toggle(s: StoreName) {
    chosen = chosen.includes(s) ? chosen.filter((x) => x !== s) : [...chosen, s];
  }

  function ask() {
    typed = '';
    open = true;
  }

  async function run() {
    try {
      await deleteChosen($state.snapshot(chosen), backupJson());
      showToast(`Deleted ${names}`);
      chosen = [];
    } catch (e) {
      showToast(`Nothing deleted: ${(e as Error).message}`);
    }
  }
</script>

<section class="card stack">
  <h2>Manage data</h2>
  <p class="hint">Delete whole kinds of data, for example after testing.{demo ? '' : ' A full backup is saved to the repo first.'}</p>
  <div class="types">
    {#each DATA_TYPES as d (d.store)}
      <label class="toggle">
        <input type="checkbox" checked={chosen.includes(d.store)} onchange={() => toggle(d.store)} />
        <span class="grow">{d.label}</span>
        <span class="muted">{counts[d.store]}</span>
      </label>
    {/each}
  </div>
  {#each warnings as w (w)}<p class="warning">{w}</p>{/each}
  <button type="button" class="btn btn-danger" disabled={!chosen.length} onclick={ask}>Delete selected…</button>
</section>

<ConfirmSheet bind:open title="Delete data?" confirmLabel="Delete" danger disabled={typed !== 'DELETE'} onconfirm={run}>
  <div class="stack">
    {#if demo}
      <p>Deletes {total} records ({names}) on this device.</p>
    {:else}
      <p>
        Saves a backup of all data to the backups folder of the data repo, then deletes {total} records ({names}) from the
        repo and this device in one commit. Other devices remove them at their next sync.
      </p>
    {/if}
    {#each warnings as w (w)}<p class="warning">{w}</p>{/each}
    <div class="field">
      <label for="delete-confirm">Type DELETE to confirm</label>
      <input id="delete-confirm" class="input" bind:value={typed} autocomplete="off" autocapitalize="characters" />
    </div>
  </div>
</ConfirmSheet>

<style>
  .stack {
    display: grid;
    gap: 10px;
  }
  .types {
    display: grid;
    gap: 2px;
  }
  .toggle {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--tap);
  }
</style>
