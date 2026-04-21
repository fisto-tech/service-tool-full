const express = require('express');
const router = express.Router();
const serviceCallController = require('../controllers/serviceCall.controller');

router.get('/', serviceCallController.getAllCalls);
router.get('/pending', serviceCallController.getPendingAssignments);
router.post('/', serviceCallController.createCall);
router.post('/assign', serviceCallController.assignServiceCall);

module.exports = router;
