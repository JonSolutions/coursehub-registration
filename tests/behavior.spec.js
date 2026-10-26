const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

async function createCourse(request, title, credits, costPerCredit) {
  const resp = await request.post(`${BACKEND}/api/courses`, { data: { title, credits, costPerCredit } });
  expect(resp.ok(), `creating course "${title}" should succeed`).toBeTruthy();
  return resp.json();
}

test('[P2P] can add a new course to the catalog', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const uId = uniqueId('course');
  await page.fill('input[placeholder="Course Title"]', uId);
  await page.fill('input[placeholder="Credits"]', '3');
  await page.fill('input[placeholder="Fee/Credit"]', '50');
  await page.click('[data-testid="add-course-btn"]');
  await expect(page.locator('.container')).toContainText(uId);
});

test('[F2P][D1] a 5-credit course at $19.99/credit does not drop a penny on total tuition', async ({
  request,
  page
}) => {
  // 5 * 19.99 = 99.95, but 19.99 * 5 * 100 === 9994.999999999998 in
  // floating point, so flooring lands on 99.94 instead of rounding up to
  // the correct 99.95. (3 credits at this price does NOT drift --
  // 19.99 * 3 * 100 is exactly 5997 -- so it can't be used to catch this.)
  const course = await createCourse(request, uniqueId('d1-float'), 5, 19.99);
  const enrollResp = await request.post(`${BACKEND}/api/courses/${course.id}/enroll`);
  expect(enrollResp.ok(), 'the enrollment itself should succeed').toBeTruthy();

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const tracker = page.getByTestId('tuition-tracker');

  // Assert directly on the locator rather than capturing a single
  // .innerText() snapshot first -- domcontentloaded only guarantees the
  // page's HTML/JS has loaded, not that React's async fetchData() call
  // has resolved and re-rendered yet. Asserting on a plain string bypasses
  // Playwright's built-in polling; asserting on the locator itself retries
  // until the fetch actually completes or the timeout is reached.
  await expect(
    tracker,
    'a 5-credit course at $19.99/credit must total exactly $99.95, not $99.94'
  ).toHaveText(/\$99\.95(?!\d)/, { timeout: 8000 });
  const tuitionText = await tracker.innerText();
  writeJson('d1_tuition_text.json', { tuitionText });
});

test('[F2P][D7] enrolling in a course that brings total credits exactly to 18 is accepted', async ({ request }) => {
  // This test runs immediately after D1 and before any other test that
  // enrolls in something, so the /api/data endpoint's reported total is
  // still accurate at this point (D2's drop-related bug hasn't had a
  // chance to leak anything into it yet). Sizing this course to land
  // exactly on the limit from that baseline, then dropping it again
  // afterward, tests the boundary without permanently consuming capacity
  // that later tests in this file still need.
  const before = await (await request.get(`${BACKEND}/api/data`)).json();
  const remaining = 18 - before.totalCredits;
  expect(remaining, 'test setup assumption: some credit capacity should remain at this point in the suite').toBeGreaterThan(
    0
  );

  const exactFitCourse = await createCourse(request, uniqueId('d7-exact'), remaining, 10);
  const enrollResp = await request.post(`${BACKEND}/api/courses/${exactFitCourse.id}/enroll`);
  writeJson('d7_status.json', { status: enrollResp.status(), before: before.totalCredits, remaining });

  expect(
    enrollResp.ok(),
    'enrolling in a course that brings total credits exactly to the 18 limit must be permitted'
  ).toBeTruthy();

  if (enrollResp.ok()) {
    // Free up the capacity this test used so later tests in the suite
    // still have room to enroll in their own courses.
    const enrolled = await enrollResp.json();
    await request.post(`${BACKEND}/api/enrollments/${enrolled.id}/drop`);
  }
});

test('[F2P][D2] dropped courses do not count against the maximum credit limit', async ({ request, page }) => {
  // This app tracks a single implicit student, so other tests' successful
  // enrollments contribute to the same running total -- comparing before
  // and after this test's own enroll-then-drop is what makes this robust
  // to that shared state, rather than assuming the total returns to a
  // hardcoded 0.
  const before = await (await request.get(`${BACKEND}/api/data`)).json();

  const course = await createCourse(request, uniqueId('d2-integrity'), 1, 100);
  const enrollResp = await request.post(`${BACKEND}/api/courses/${course.id}/enroll`);
  const enrollment = await enrollResp.json();

  await request.post(`${BACKEND}/api/enrollments/${enrollment.id}/drop`);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const tracker = page.getByTestId('credit-tracker');

  await expect(
    tracker,
    'a dropped course must be completely excluded from the credit total'
  ).toHaveText(`Credits: ${before.totalCredits} / 18`, { timeout: 8000 });
  const creditText = await tracker.innerText();
  writeJson('d2_credit_text.json', { creditText, beforeCredits: before.totalCredits });
});

test('[F2P][D3] enrolling in a course instantly updates the credit tracker on the UI', async ({ request, page }) => {
  const course = await createCourse(request, uniqueId('d3-stale'), 1, 50);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const tracker = page.getByTestId('credit-tracker');
  const textBefore = await tracker.innerText();

  await page.getByTestId(`enroll-btn-${course.id}`).click();

  await expect(
    tracker,
    'the credit tracker must update immediately after enrolling, without a page reload'
  ).not.toHaveText(textBefore, { timeout: 8000 });
});

test('[F2P][D4] deleting a course successfully removes it', async ({ request, page }) => {
  const course = await createCourse(request, uniqueId('d4-delete'), 2, 10);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const deleteButton = page.getByTestId(`del-course-${course.id}`);
  await deleteButton.waitFor({ state: 'attached', timeout: 10000 });
  await deleteButton.click();

  await expect(page.getByTestId(`course-${course.id}`)).toHaveCount(0, { timeout: 8000 });

  const listRes = await request.get(`${BACKEND}/api/data`);
  const data = await listRes.json();
  const found = data.courses.find((c) => c.id === course.id);
  writeJson('d4_course_after.json', found);

  expect(found, 'the delete route must correctly coerce the ID and actually remove the course').toBeUndefined();
});

test('[F2P][D5] rapid double-clicking Enroll only creates one enrollment', async ({ page, request }) => {
  const uId = uniqueId('d5-race');
  await createCourse(request, uId, 1, 10);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  const card = page.locator('.course-card', { hasText: uId });
  const enrollButton = card.locator('button', { hasText: 'Enroll' });
  await enrollButton.waitFor({ state: 'attached', timeout: 10000 });

  // Dispatch two clicks back-to-back inside the page's own JS turn, before
  // either handler has had a chance to await anything -- two separate
  // locator.click() calls can get serialized by Playwright's own
  // actionability waiting and land after the first enrollment already
  // completed, which would pass vacuously either way.
  await enrollButton.evaluate((el) => {
    el.click();
    el.click();
  });

  await page.waitForTimeout(1000);
  const res = await request.get(`${BACKEND}/api/data`);
  const data = await res.json();
  const course = data.courses.find((c) => c.title === uId);
  const enrolls = data.enrollments.filter((e) => e.courseId === course.id);
  writeJson('d5_enrollments.json', enrolls);

  expect(enrolls.length, 'a rapid double-click on Enroll must not create the same enrollment twice').toBe(1);
});

test('[F2P][D6] course cards wrap to a new row instead of overflowing off-screen horizontally', async ({
  request,
  page
}) => {
  for (let i = 0; i < 5; i++) {
    // eslint-disable-next-line no-await-in-loop
    await createCourse(request, uniqueId(`d6-layout-${i}`), 3, 10);
  }

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.course-card', { timeout: 10000 });
  const cards = await page.locator('.course-card').all();
  expect(cards.length, 'expected at least 5 course cards to be rendered').toBeGreaterThanOrEqual(5);

  const box1 = await cards[0].boundingBox();
  const box5 = await cards[4].boundingBox();
  writeJson('d6_boxes.json', { box1, box5 });

  // If flex-wrap is missing, box5 stays on the same horizontal plane as
  // box1 and overflows off-screen to the right. If wrapping works, box5
  // lands on a strictly lower row.
  expect(box5.y, 'cards must wrap to a new row instead of overflowing on a single line').toBeGreaterThan(box1.y);
});

test('[P2P] a new course with no enrollments does not affect the credit or tuition totals', async ({ request }) => {
  const before = await (await request.get(`${BACKEND}/api/data`)).json();
  await createCourse(request, uniqueId('p2p-unenrolled'), 4, 25);
  const after = await (await request.get(`${BACKEND}/api/data`)).json();

  expect(after.totalCredits, 'adding a course without enrolling should not change the credit total').toBe(
    before.totalCredits
  );
  expect(after.totalTuition, 'adding a course without enrolling should not change the tuition total').toBe(
    before.totalTuition
  );
});
