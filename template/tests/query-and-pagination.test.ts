import { describe, expect, it } from 'vitest';
import { buildProductFilter } from '../src/utils/query-builders';
import { buildPaginationMeta, parsePagination } from '../src/utils/pagination';
import { HttpError } from '../src/utils/http-error';

describe('buildProductFilter', () => {
  it('retorna objeto vazio quando nenhum filtro é informado', () => {
    expect(buildProductFilter({})).toEqual({});
  });

  it('constrói filtro de igualdade booleana (ativo)', () => {
    expect(buildProductFilter({ ativo: 'true' })).toEqual({ ativo: true });
    expect(buildProductFilter({ ativo: 'false' })).toEqual({ ativo: false });
  });

  it('constrói filtro de comparação ($lte) para estoqueMax', () => {
    expect(buildProductFilter({ estoqueMax: '10' })).toEqual({ estoque: { $lte: 10 } });
  });

  it('constrói filtro de intervalo ($gte e $lte) para preço', () => {
    expect(buildProductFilter({ precoMin: '100', precoMax: '500' })).toEqual({
      preco: { $gte: 100, $lte: 500 },
    });
  });

  it('escapa caracteres especiais de regex e limita o tamanho do termo', () => {
    const filter = buildProductFilter({ termo: 'usb (3.0)+*' }) as { $or: Array<Record<string, RegExp>> };
    expect(Array.isArray(filter.$or)).toBe(true);
    expect(filter.$or[0].nome.source).toBe('usb \\(3\\.0\\)\\+\\*');
    expect(filter.$or[0].nome.flags).toBe('i');

    expect(() => buildProductFilter({ termo: 'a'.repeat(51) })).toThrow(HttpError);
  });

  it('combina múltiplos filtros com $and por padrão e $or quando modo=ou', () => {
    expect(buildProductFilter({ ativo: 'true', precoMin: '100' })).toEqual({
      $and: [{ ativo: true }, { preco: { $gte: 100 } }],
    });

    expect(buildProductFilter({ ativo: 'true', precoMin: '100', modo: 'ou' })).toEqual({
      $or: [{ ativo: true }, { preco: { $gte: 100 } }],
    });
  });

  it('constrói filtro de existência ($exists) para somenteComDescricao', () => {
    expect(buildProductFilter({ somenteComDescricao: 'true' })).toEqual({
      descricao: { $exists: true, $nin: [null, ''] },
    });
  });

  it('rejeita operadores MongoDB arbitrários enviados pelo cliente', () => {
    expect(() => buildProductFilter({ $where: '1 == 1' })).toThrow(HttpError);
    expect(() => buildProductFilter({ preco: { $gt: 0 } })).toThrow(HttpError);
  });
});

describe('parsePagination', () => {
  it('usa valores padrão (page=1, limit=10) e ordenação estável', () => {
    const result = parsePagination();
    expect(result.page).toBe(1);
    expect(result.limit).toBe(10);
    expect(result.skip).toBe(0);
    expect(result.sort).toEqual({ createdAt: -1, _id: -1 });
  });

  it('limita limit ao máximo de 50 mesmo quando cliente pede 100', () => {
    const result = parsePagination('2', '100');
    expect(result.page).toBe(2);
    expect(result.limit).toBe(50);
    expect(result.skip).toBe(50);
  });

  it('calcula corretamente os metadados de paginação', () => {
    expect(buildPaginationMeta(1, 5, 16)).toEqual({
      page: 1,
      limit: 5,
      total: 16,
      totalPages: 4,
    });
  });

  it('rejeita page ou limit inválidos', () => {
    expect(() => parsePagination('0', '10')).toThrow(HttpError);
    expect(() => parsePagination('abc', '10')).toThrow(HttpError);
    expect(() => parsePagination('1', '-5')).toThrow(HttpError);
  });
});
