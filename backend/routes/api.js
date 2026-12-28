const express = require('express');
const { requireAuth } = require('../middleware/requireAuth');
const { requireCsrf } = require('../middleware/csrf');
const projectController = require('../controllers/projectController');
const readingController = require('../controllers/readingController');
const overviewController = require('../controllers/overviewController');
const profileController = require('../controllers/profileController');

const router = express.Router();
router.use(requireAuth);
router.use((req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return requireCsrf(req, res, next);
  }
  next();
});

router.get('/projects', projectController.list);
router.post('/projects', projectController.create);
router.put('/projects/:id', projectController.update);
router.delete('/projects/:id', projectController.remove);

router.get('/readings', readingController.list);
router.post('/readings', readingController.create);
router.put('/readings/:id', readingController.update);
router.patch('/readings/:id/read', readingController.setRead);
router.delete('/readings/:id', readingController.remove);

router.get('/dashboard', overviewController.dashboard);
router.get('/calendar', overviewController.calendar);
router.get('/analytics', overviewController.analytics);

router.get('/profile', (req, res) => res.json({ user: req.session.user }));
router.put('/profile', profileController.update);

module.exports = router;
