import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

export default function App() {
  const [data, setData] = useState({ courses: [], enrollments: [], totalCredits: 0, totalTuition: 0 });
  const [form, setForm] = useState({ title: '', credits: '', costPerCredit: '' });
  const [error, setError] = useState('');

  const fetchData = useCallback(async () => {
    setData(await api.getData());
  }, []);

  useEffect(() => {
    fetchData().catch((e) => setError(e.message));
  }, [fetchData]);

  async function addCourse(e) {
    e.preventDefault();
    setError('');
    try {
      await api.createCourse(form.title, form.credits, form.costPerCredit);
      setForm({ title: '', credits: '', costPerCredit: '' });
      await fetchData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteCourse(id) {
    setError('');
    try {
      await api.deleteCourse(id);
      await fetchData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function enroll(courseId) {
    setError('');
    try {
      await api.enrollCourse(courseId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function dropCourse(enrId) {
    setError('');
    try {
      await api.dropEnrollment(enrId);
      await fetchData();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <div className="dashboard-header">
        <div>
          <h1 style={{ margin: '0 0 10px 0' }}>CourseHub Portal</h1>
          <form onSubmit={addCourse}>
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Course Title"
              required
              style={{ width: '200px' }}
            />
            <input
              value={form.credits}
              onChange={(e) => setForm({ ...form, credits: e.target.value })}
              type="number"
              placeholder="Credits"
              required
              style={{ width: '80px' }}
            />
            <input
              value={form.costPerCredit}
              onChange={(e) => setForm({ ...form, costPerCredit: e.target.value })}
              type="number"
              step="0.01"
              placeholder="Fee/Credit"
              required
              style={{ width: '100px' }}
            />
            <button type="submit" data-testid="add-course-btn">
              Add to Catalog
            </button>
          </form>
        </div>
        <div className="stat-box">
          <h3 data-testid="credit-tracker">Credits: {data.totalCredits} / 18</h3>
          <p data-testid="tuition-tracker">Total Tuition: ${data.totalTuition.toFixed(2)}</p>
        </div>
      </div>

      {error && (
        <div className="banner banner--error" data-testid="error-banner">
          {error}
        </div>
      )}

      <h2>Course Catalog</h2>
      <div className="course-grid" data-testid="catalog-grid">
        {data.courses.map((course) => {
          const isEnrolled = data.enrollments.some((e) => e.courseId === course.id);
          return (
            <div key={course.id} className="course-card" data-testid={`course-${course.id}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <h4>{course.title}</h4>
                <button
                  className="btn-danger"
                  style={{ padding: '4px 8px', fontSize: '12px' }}
                  onClick={() => deleteCourse(course.id)}
                  data-testid={`del-course-${course.id}`}
                >
                  X
                </button>
              </div>
              <p>
                {course.credits} Credits | ${course.costPerCredit}/cr
              </p>
              <button
                onClick={() => enroll(course.id)}
                disabled={isEnrolled}
                style={{ width: '100%', background: isEnrolled ? '#bdc3c7' : '#007bff' }}
                data-testid={`enroll-btn-${course.id}`}
              >
                {isEnrolled ? 'Enrolled' : 'Enroll'}
              </button>
            </div>
          );
        })}
      </div>

      <h2>My Schedule</h2>
      <div style={{ background: 'white', padding: '20px', borderRadius: '8px', border: '1px solid #e1e8ed' }}>
        {data.enrollments.length === 0 && <p style={{ color: '#7f8c8d', margin: 0 }}>No courses enrolled.</p>}
        {data.enrollments.map((enr) => {
          const c = data.courses.find((course) => course.id === enr.courseId);
          if (!c) return null;
          return (
            <div
              key={enr.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '10px 0',
                borderBottom: '1px dashed #ecf0f1'
              }}
              data-testid={`enr-${enr.id}`}
            >
              <span>
                <strong>{c.title}</strong> - {c.credits} Credits
              </span>
              <button className="btn-danger" onClick={() => dropCourse(enr.id)} data-testid={`drop-btn-${enr.id}`}>
                Drop
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
