import { AppError } from '../utils/AppError.js';

export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(new AppError(details[0]?.message || 'Some fields are invalid.', 400, details));
  }
  // Express 4 allows reassigning these; downstream code reads the validated copy.
  req[source] = result.data;
  next();
};
