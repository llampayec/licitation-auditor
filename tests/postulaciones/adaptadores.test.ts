import { describe, expect, it } from 'vitest';
import { delBancoMundial, delBid, fecha } from '@/core/postulaciones/engine/adaptadores';

// Estructura y nombres de campo verificados contra las dos APIs el 2026-12-04.
const BM = {
  rows: 2,
  total: 3224,
  procnotices: [
    {
      id: 'OP00484767',
      notice_type: 'Request for Expression of Interest',
      noticedate: '30-Nov-2026',
      project_ctry_name: 'Peru',
      project_name: 'AREQUIPA-COLCA',
      bid_reference_no: 'REF-1',
      bid_description: 'Technical advisor for coordinating and implementing the investment program',
      submission_date: '15-Dec-2026',
    },
    {
      id: 'OP00484770',
      notice_type: 'Contract Award',
      noticedate: '30-Nov-2026',
      project_ctry_name: 'Peru',
      bid_description: 'DISEÑO Y CONSTRUCCION DE TRES PROYECTOS DE RIEGO TECNIFICADO',
    },
  ],
};

const BID = {
  success: true,
  result: {
    total: 237,
    records: [
      {
        noticeid: '39850',
        type: 'SPECIFIC',
        countryname: 'PERU',
        noticetitle: 'Contratación del servicio de implementación de una solución integral de seguridad',
        publicationdate: '2026-11-27 04:00:00',
        deadline: '2027-01-20',
        documenturl: 'https://idbdocs.iadb.org/wsdocs/getdocument.aspx?docnum=EZIDB0000908-970',
      },
      {
        noticeid: '38474',
        type: 'AWARD',
        countryname: 'PERU',
        noticetitle: 'Contratación de un consultor especialista en Inversión Pública 1',
        publicationdate: '2026-07-22 04:00:00',
        deadline: '',
        documenturl: 'https://idbdocs.iadb.org/wsdocs/getdocument.aspx?docnum=EZIDB0000908-703',
      },
    ],
  },
};

describe('las fuentes que publican datos estructurados', () => {
  it('lee las dos formas de fecha que usan estas APIs, y nada más', () => {
    expect(fecha('30-Nov-2026')).toBe('2026-11-30');
    expect(fecha('2026-11-27 04:00:00')).toBe('2026-11-27');
    expect(fecha('')).toBeNull();
    expect(fecha('próximamente')).toBeNull();
    expect(fecha(undefined)).toBeNull();
  });

  // Una adjudicación ya tiene ganador: no es una oportunidad.
  it('Banco Mundial: toma el aviso y descarta la adjudicación', () => {
    const r = delBancoMundial(BM);
    expect(r).toHaveLength(1);
    expect(r[0]!.publicada).toBe('2026-11-30');
    expect(r[0]!.presentacion).toBe('2026-12-15');
    expect(r[0]!.region).toBe('Peru');
    expect(r[0]!.enlace).toBe('https://projects.worldbank.org/en/projects-operations/procurement-detail/OP00484767');
  });

  it('BID: toma el aviso vigente y descarta la adjudicación', () => {
    const r = delBid(BID);
    expect(r).toHaveLength(1);
    expect(r[0]!.codigo).toBe('39850');
    expect(r[0]!.publicada).toBe('2026-11-27');
    expect(r[0]!.presentacion).toBe('2027-01-20');
    expect(r[0]!.enlace).toContain('idbdocs.iadb.org');
  });

  it('una respuesta vacía o con otra forma no revienta ni inventa', () => {
    expect(delBancoMundial({})).toEqual([]);
    expect(delBancoMundial(null)).toEqual([]);
    expect(delBid({ success: true, result: {} })).toEqual([]);
    expect(delBid('no es json')).toEqual([]);
  });
});
