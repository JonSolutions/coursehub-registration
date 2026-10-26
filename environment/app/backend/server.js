const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// In-memory data store. Kept intentionally simple since the app only
// needs to survive a single server process lifetime for this exercise.
// The app assumes a single logged-in student, matching how the actual
// registration portal this is modeled on scopes a session.
let courses = [];
let nextCourseId = 1;
let enrollments = [];
let nextEnrollId = 1;

const STUDENT_ID = 1;

function findCourse(id) {
  return courses.find((c) => c.id === id) || null;
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/data', (req, res) => {
  let totalCredits = 0;
  let totalTuition = 0;

  enrollments.forEach((enr) => {
    if (enr.studentId === STUDENT_ID) {
      const course = findCourse(enr.courseId);
      if (course) {
        totalCredits += course.credits;
        if (!enr.dropped) {
          totalTuition += Math.floor(course.credits * course.costPerCredit * 100) / 100;
        }
      }
    }
  });

  res.json({
    courses,
    enrollments: enrollments.filter((e) => e.studentId === STUDENT_ID && !e.dropped),
    totalCredits,
    totalTuition: Math.round(totalTuition * 100) / 100
  });
});

app.post('/api/courses', (req, res) => {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const credits = Number(req.body.credits);
  const costPerCredit = Number(req.body.costPerCredit);
  if (!title || !Number.isFinite(credits) || credits <= 0 || !Number.isFinite(costPerCredit) || costPerCredit < 0) {
    return res.status(400).json({ error: 'title, positive credits, and a non-negative cost per credit are required' });
  }
  const newCourse = { id: nextCourseId++, title, credits, costPerCredit };
  courses.push(newCourse);
  res.status(201).json(newCourse);
});

app.delete('/api/courses/:id', (req, res) => {
  const id = req.params.id;
  const initLength = courses.length;
  courses = courses.filter((c) => c.id !== id);
  if (courses.length === initLength) {
    return res.status(404).json({ error: `no course with id ${id}` });
  }
  res.status(200).json({ deleted: true, id });
});

app.post('/api/courses/:id/enroll', (req, res) => {
  const courseId = Number(req.params.id);
  const course = findCourse(courseId);
  if (!course) {
    return res.status(404).json({ error: `no course with id ${courseId}` });
  }

  let currentCredits = 0;
  enrollments.forEach((enr) => {
    if (enr.studentId === STUDENT_ID && !enr.dropped) {
      const c = findCourse(enr.courseId);
      if (c) currentCredits += c.credits;
    }
  });

  if (currentCredits + course.credits >= 18) {
    return res.status(400).json({ error: 'this would exceed the maximum credit limit of 18' });
  }

  const newEnrollment = { id: nextEnrollId++, studentId: STUDENT_ID, courseId: course.id, dropped: false };
  enrollments.push(newEnrollment);
  res.status(201).json(newEnrollment);
});

app.post('/api/enrollments/:id/drop', (req, res) => {
  const id = Number(req.params.id);
  const enr = enrollments.find((e) => e.id === id);
  if (!enr) {
    return res.status(404).json({ error: `no enrollment with id ${id}` });
  }
  enr.dropped = true;
  res.status(200).json({ dropped: true, id });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`CourseHub backend listening on port ${PORT}`);
});

module.exports = app;
