import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { ok } from '../../common/http/response.js';
import { AppError } from '../../common/http/errors.js';
import { env } from '../../config/env.js';
import { toAuthUser, accessibleFirmIds } from '../users/user.service.js';
import { FirmModel } from '../firms/firm.model.js';
import { UserModel } from '../users/user.model.js';
import {
  registerUser,
  loginUser,
  refreshAuth,
  logoutUser,
  forgotPassword,
  resetPassword,
  changePassword,
  setRefreshCookie,
} from './auth.service.js';
import { REFRESH_COOKIE, refreshCookieOptions } from './services/jwt.service.js';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  profileSchema,
} from './auth.schema.js';

const router = Router();

router.post(
  '/register',
  validateRequest({ body: registerSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    await registerUser(req.body);
    const login = await loginUser(req.body.email, req.body.password);
    setRefreshCookie(res, login.refreshToken);
    const { refreshToken, ...rest } = login; // refresh token travels only in the HttpOnly cookie
    void refreshToken;
    ok(res, rest, 201);
  }),
);

router.post(
  '/login',
  validateRequest({ body: loginSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const login = await loginUser(req.body.email, req.body.password);
    setRefreshCookie(res, login.refreshToken);
    const { refreshToken, refreshExpiresAt, ...rest } = login;
    void refreshToken;
    ok(res, { ...rest, refreshExpiresAt });
  }),
);

router.post(
  '/refresh',
  asyncHandler(async (req: Request, res: Response) => {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) throw AppError.authentication('Missing refresh token');
    const refreshed = await refreshAuth(token);
    setRefreshCookie(res, refreshed.refreshToken);
    const { refreshToken: rt, refreshExpiresAt, ...rest } = refreshed;
    void rt;
    ok(res, { ...rest, refreshExpiresAt });
  }),
);

router.post(
  '/logout',
  asyncHandler(async (req: Request, res: Response) => {
    const token = req.cookies?.[REFRESH_COOKIE];
    await logoutUser(token);
    const { maxAge, ...cookieOpts } = refreshCookieOptions();
    void maxAge;
    res.clearCookie(REFRESH_COOKIE, cookieOpts);
    ok(res, { success: true });
  }),
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, { user: req.user });
  }),
);

router.post(
  '/forgot-password',
  validateRequest({ body: forgotPasswordSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const token = await forgotPassword(req.body.email);
    // In development we return the token to allow testing; never do this in production.
    // The token is exposed only outside production, to make local testing possible.
    ok(res, { success: true, ...(token && env.NODE_ENV !== 'production' ? { resetToken: token } : {}) });
  }),
);

router.post(
  '/reset-password',
  validateRequest({ body: resetPasswordSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    await resetPassword(req.body.token, req.body.password);
    ok(res, { success: true });
  }),
);

router.post(
  '/change-password',
  authenticate,
  validateRequest({ body: changePasswordSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    await changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword);
    ok(res, { success: true });
  }),
);

// The /me namespace (authenticated, firm-agnostic)
const meRouter = Router();
meRouter.use(authenticate);

meRouter.get(
  '/firms',
  asyncHandler(async (req: Request, res: Response) => {
    const ids = accessibleFirmIds(req.user!);
    const filter: any = { isDeleted: false, status: 'active' };
    if (ids[0] !== '*') filter._id = { $in: ids };
    const firms = await FirmModel.find(filter).select('name code city state financialYear settings numberingSettings');
    ok(
      res,
      firms.map((f: any) => ({
        id: String(f._id),
        name: f.name,
        code: f.code,
        city: f.city,
        state: f.state,
        financialYear: f.financialYear ?? '',
        settings: f.settings ?? {},
        numberingSettings: f.numberingSettings ?? {},
      })),
    );
  }),
);

meRouter.get(
  '/permissions',
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, { role: req.user!.role, permissions: req.user!.permissions, firmPermissions: req.user!.firmPermissions });
  }),
);

meRouter.patch(
  '/profile',
  validateRequest({ body: profileSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const patch: any = {};
    if (req.body.name) patch.name = req.body.name;
    if (req.body.email && req.body.email.toLowerCase() !== req.user!.email) {
      patch.email = req.body.email.toLowerCase();
      patch.emailVerified = false;
    }
    if (req.body.phone !== undefined) patch.phone = req.body.phone;
    patch.updatedBy = req.user!.id;
    const user = await UserModel.findOneAndUpdate({ _id: req.user!.id, isDeleted: false }, { $set: patch }, { new: true });
    if (!user) throw AppError.notFound('User not found');
    ok(res, { user: toAuthUser(user as any) });
  }),
);

export const authRouter: Router = router;
export const meRouterExport: Router = meRouter;
