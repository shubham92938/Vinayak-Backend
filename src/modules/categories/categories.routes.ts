import { Router, Request } from 'express';
import { createCrudRoutes } from '../../common/crud/crud.routes.js';
import { AppError } from '../../common/http/errors.js';
import { categoryRepository } from './categories.repository.js';
import { categoryCreateSchema, categoryUpdateSchema, categoryQuerySchema } from './categories.schema.js';

const router = createCrudRoutes({
  basePath: '/categories',
  module: 'Categories',
  repo: categoryRepository,
  createSchema: categoryCreateSchema,
  updateSchema: categoryUpdateSchema,
  sortAllowlist: { name: 1, code: 1, status: 1, createdAt: 1 },
  searchFields: ['name', 'code', 'description'],
  extraQuerySchema: categoryQuerySchema,
  beforeCreate: async (body, req: Request) => {
    if (await categoryRepository.codeExists(req.firmId!, body.code)) {
      throw AppError.duplicate('A category with this code already exists in the firm');
    }
    return body;
  },
});

export const categoriesRouter: Router = router;
