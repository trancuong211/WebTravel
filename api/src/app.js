const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const { HttpError } = require('./http-error');
const { requireJson } = require('./middleware/content-type');
const healthRouter = require('./routes/health');
const authRouter = require('./routes/auth');
const tagsRouter = require('./routes/tags');
const placesRouter = require('./routes/places');
const reviewsRouter = require('./routes/reviews');
const bookingsRouter = require('./routes/bookings');
const searchRouter = require('./routes/search');
const ownerRouter = require('./routes/owner');
const adminRouter = require('./routes/admin');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({
    origin: process.env.WEB_ORIGIN || 'http://localhost:5173',
    credentials: true,
  }));
  app.use(cookieParser());
  app.use(requireJson);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/tags', tagsRouter);
  app.use('/api/search', searchRouter);
  app.use('/api/places/:id/reviews', reviewsRouter);
  app.use('/api/places', placesRouter);
  app.use('/api/bookings', bookingsRouter);
  app.use('/api/owner', ownerRouter);
  app.use('/api/admin', adminRouter);

  app.use((req, res) => {
    res.status(404).json({ error: 'Không tìm thấy đường dẫn' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Dữ liệu JSON không hợp lệ' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(400).json({ error: 'Dữ liệu gửi lên quá lớn' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Lỗi máy chủ' });
  });

  return app;
}

module.exports = { createApp };
