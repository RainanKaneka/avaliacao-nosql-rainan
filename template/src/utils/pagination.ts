import { PaginationMeta } from '../types/api';
import { HttpError } from './http-error';

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;

export interface ParsedPagination {
  page: number;
  limit: number;
  skip: number;
  sort: Record<string, 1 | -1>;
}

function parsePositiveInteger(value: unknown, paramName: string): number {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new HttpError(400, `Parâmetro ${paramName} deve ser um inteiro positivo.`);
  }
  const raw = typeof value === 'string' ? value.trim() : String(value);
  if (!/^\d+$/.test(raw)) {
    throw new HttpError(400, `Parâmetro ${paramName} deve ser um inteiro positivo.`);
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new HttpError(400, `Parâmetro ${paramName} deve ser maior ou igual a 1.`);
  }
  return parsed;
}

/**
 * Converte e valida parâmetros de paginação (page e limit) com limite máximo de 50 itens,
 * cálculo de skip e ordenação estável por createdAt e _id.
 *
 * Paginação por cursor (keyset pagination) é preferível quando a coleção possui grande volume
 * de documentos (evita o custo linear de skip elevado no MongoDB) ou quando há inserções e
 * remoções frequentes durante a navegação, evitando itens duplicados ou pulados entre páginas.
 */
export function parsePagination(
  page?: unknown,
  limit?: unknown,
  maxLimit: number = MAX_LIMIT,
): ParsedPagination {
  const parsedPage =
    page === undefined || page === '' ? DEFAULT_PAGE : parsePositiveInteger(page, 'page');

  const rawLimit =
    limit === undefined || limit === '' ? DEFAULT_LIMIT : parsePositiveInteger(limit, 'limit');

  const parsedLimit = Math.min(rawLimit, maxLimit);
  const skip = (parsedPage - 1) * parsedLimit;

  return {
    page: parsedPage,
    limit: parsedLimit,
    skip,
    sort: { createdAt: -1, _id: -1 },
  };
}

export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}
