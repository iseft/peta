// Google Play Developer API: releases and the store listing from the repo,
// instead of clicking through Play Console. Runs through op-run with the
// teresa-release-mobile vault, which holds the service account's key:
//
//   pnpm run play status                         tracks and their releases
//   pnpm run play release [--track internal]     upload this build's .aab (app.json's versionCode)
//   pnpm run play promote <versionCode> --to production [--rollout 0.2] --yes
//   pnpm run play listing --yes                  short + full description and phone screenshots
//
// Release notes come from docs/store-listing/release-notes/<versionCode>.txt
// (500 characters max). Every change is sent for review when it's committed,
// like "Send changes for review" in Play Console; --no-review leaves it for
// Play Console's Publishing overview instead. While other changes are in
// review, a commit fails instead of cancelling that review (the API's
// default); --cancel-review cancels it and resubmits everything together.
import { createReadStream, existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { androidpublisher, auth } from '@googleapis/androidpublisher';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STORE = join(ROOT, 'docs', 'store-listing');
const APP = JSON.parse(readFileSync(join(ROOT, 'apps', 'mobile', 'app.json'), 'utf8')).expo;
const PACKAGE_NAME = APP.android.package;
const TRACKS = ['internal', 'alpha', 'beta', 'production'];
// Play's own limits.
const SHORT_DESCRIPTION_MAX = 80;
const FULL_DESCRIPTION_MAX = 4000;
const RELEASE_NOTES_MAX = 500;

const fail = (message) => {
  console.error(`play: ${message}`);
  process.exit(1);
};

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    track: { type: 'string', default: 'internal' },
    to: { type: 'string' },
    rollout: { type: 'string' },
    yes: { type: 'boolean', default: false },
    'no-review': { type: 'boolean', default: false },
    'cancel-review': { type: 'boolean', default: false },
  },
});
const [command, ...args] = positionals;
const sendForReview = !options['no-review'];

if (!process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON) {
  fail('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not set. Run: pnpm run play <command>');
}
const key = JSON.parse(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
const play = androidpublisher({
  version: 'v3',
  auth: new auth.JWT({
    email: key.client_email,
    key: key.private_key,
    scopes: ['https://www.googleapis.com/auth/androidpublisher'],
  }),
});

// Every change goes through an edit: changes inside it apply together on
// commit, or not at all.
async function withEdit(work, { commit }) {
  const { data: edit } = await play.edits.insert({ packageName: PACKAGE_NAME });
  const editId = edit.id;
  try {
    const result = await work(editId);
    if (commit) {
      await play.edits.commit({
        packageName: PACKAGE_NAME,
        editId,
        changesNotSentForReview: !sendForReview,
        changesInReviewBehavior: options['cancel-review'] ? 'CANCEL_IN_REVIEW_AND_SUBMIT' : 'ERROR_IF_IN_REVIEW',
      });
      console.log(sendForReview ? 'Committed and sent for review.' : 'Committed. Send it for review in Play Console → Publishing overview.');
    } else {
      await play.edits.delete({ packageName: PACKAGE_NAME, editId });
    }
    return result;
  } catch (error) {
    await play.edits.delete({ packageName: PACKAGE_NAME, editId }).catch(() => {});
    throw error;
  }
}

function requireYes(what) {
  if (!options.yes) fail(`${what} is public. Add --yes to go ahead.`);
}

function readReleaseNotes(versionCode) {
  const file = join(STORE, 'release-notes', `${versionCode}.txt`);
  if (!existsSync(file)) return undefined;
  const text = readFileSync(file, 'utf8').trim();
  if (text.length > RELEASE_NOTES_MAX) {
    fail(`${file} has ${text.length} characters; Play allows ${RELEASE_NOTES_MAX}.`);
  }
  return text;
}

async function defaultLanguage(editId) {
  const { data } = await play.edits.details.get({ packageName: PACKAGE_NAME, editId });
  return data.defaultLanguage;
}

async function status() {
  await withEdit(async (editId) => {
    const { data } = await play.edits.tracks.list({ packageName: PACKAGE_NAME, editId });
    for (const track of data.tracks ?? []) {
      console.log(track.track);
      for (const release of track.releases ?? []) {
        const rollout = release.userFraction ? ` ${release.userFraction * 100}%` : '';
        console.log(`  ${release.name ?? '-'}  [${(release.versionCodes ?? []).join(', ')}]  ${release.status}${rollout}`);
      }
    }
  }, { commit: false });
}

async function release() {
  const track = options.track;
  if (!TRACKS.includes(track)) fail(`--track must be one of ${TRACKS.join(', ')}`);
  if (track === 'production') requireYes('A production release');
  const versionCode = APP.android.versionCode;
  const aab = join(ROOT, 'apps', 'mobile', 'build', `teresa-${APP.version}-${versionCode}.aab`);
  if (!existsSync(aab)) fail(`${aab} is missing. Run: pnpm run build:android:release`);
  const notes = readReleaseNotes(versionCode);
  if (!notes) console.warn(`No release notes: docs/store-listing/release-notes/${versionCode}.txt is missing.`);

  await withEdit(async (editId) => {
    console.log(`Uploading ${aab}…`);
    const { data: bundle } = await play.edits.bundles.upload(
      {
        packageName: PACKAGE_NAME,
        editId,
        media: { mimeType: 'application/octet-stream', body: createReadStream(aab) },
      },
      // An ~85 MB bundle takes a while.
      { timeout: 10 * 60 * 1000 },
    );
    if (String(bundle.versionCode) !== String(versionCode)) {
      fail(`Uploaded versionCode ${bundle.versionCode}, expected ${versionCode}.`);
    }
    await play.edits.tracks.update({
      packageName: PACKAGE_NAME,
      editId,
      track,
      requestBody: {
        track,
        releases: [{
          name: `${versionCode} (${APP.version})`,
          versionCodes: [String(versionCode)],
          status: 'completed',
          ...(notes && { releaseNotes: [{ language: await defaultLanguage(editId), text: notes }] }),
        }],
      },
    });
    console.log(`${versionCode} (${APP.version}) → ${track}`);
  }, { commit: true });
}

async function promote() {
  const versionCode = args[0];
  const target = options.to;
  if (!versionCode || !target) fail('usage: pnpm run play promote <versionCode> --to <track> [--rollout 0.2]');
  if (!TRACKS.includes(target)) fail(`--to must be one of ${TRACKS.join(', ')}`);
  if (target === 'production') requireYes('A production release');
  const rollout = options.rollout === undefined ? undefined : Number(options.rollout);
  if (rollout !== undefined && !(rollout > 0 && rollout < 1)) fail('--rollout is a fraction between 0 and 1, e.g. 0.2');

  await withEdit(async (editId) => {
    const { data } = await play.edits.tracks.list({ packageName: PACKAGE_NAME, editId });
    const source = (data.tracks ?? [])
      .flatMap((track) => (track.releases ?? []).map((r) => ({ track: track.track, release: r })))
      .find(({ track, release: r }) => track !== target && r.versionCodes?.includes(String(versionCode)));
    if (!source) fail(`No track has ${versionCode}. Upload it first: pnpm run play release`);
    const notes = readReleaseNotes(versionCode);
    await play.edits.tracks.update({
      packageName: PACKAGE_NAME,
      editId,
      track: target,
      requestBody: {
        track: target,
        releases: [{
          name: source.release.name,
          versionCodes: [String(versionCode)],
          releaseNotes: notes
            ? [{ language: await defaultLanguage(editId), text: notes }]
            : source.release.releaseNotes,
          ...(rollout === undefined ? { status: 'completed' } : { status: 'inProgress', userFraction: rollout }),
        }],
      },
    });
    console.log(`${versionCode}: ${source.track} → ${target}${rollout === undefined ? '' : ` (${rollout * 100}% of users)`}`);
  }, { commit: true });
}

// The listing's text lives in docs/store-listing/listing.md, the screenshots
// next to it (rendered by scripts/render-store-graphics.mjs).
function readListing() {
  const markdown = readFileSync(join(STORE, 'listing.md'), 'utf8');
  const shortDescription = markdown.match(/^\| Short description \| (.+?) \|/m)?.[1];
  const fullDescription = markdown.match(/^## Full description[^\n]*\n\n([\s\S]+?)\n\n## /m)?.[1];
  if (!shortDescription || !fullDescription) fail('listing.md has no short or full description.');
  if (shortDescription.length > SHORT_DESCRIPTION_MAX) {
    fail(`The short description has ${shortDescription.length} characters; Play allows ${SHORT_DESCRIPTION_MAX}.`);
  }
  if (fullDescription.length > FULL_DESCRIPTION_MAX) {
    fail(`The full description has ${fullDescription.length} characters; Play allows ${FULL_DESCRIPTION_MAX}.`);
  }
  const screenshots = readdirSync(STORE)
    .filter((name) => /^screenshot-\d+\.png$/.test(name))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  return { shortDescription, fullDescription, screenshots };
}

async function listing() {
  requireYes('The store listing');
  const { shortDescription, fullDescription, screenshots } = readListing();
  await withEdit(async (editId) => {
    const language = await defaultLanguage(editId);
    await play.edits.listings.patch({
      packageName: PACKAGE_NAME,
      editId,
      language,
      requestBody: { shortDescription, fullDescription },
    });
    await play.edits.images.deleteall({ packageName: PACKAGE_NAME, editId, language, imageType: 'phoneScreenshots' });
    for (const name of screenshots) {
      await play.edits.images.upload({
        packageName: PACKAGE_NAME,
        editId,
        language,
        imageType: 'phoneScreenshots',
        media: { mimeType: 'image/png', body: createReadStream(join(STORE, name)) },
      });
    }
    console.log(`${language}: descriptions and ${screenshots.length} phone screenshots`);
  }, { commit: true });
}

const COMMANDS = { status, release, promote, listing };
if (!COMMANDS[command]) fail('usage: pnpm run play <status|release|promote|listing>');
await COMMANDS[command]().catch((error) => fail(error.errors?.[0]?.message ?? error.message));
