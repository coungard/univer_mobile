import { apiClient } from '../src/api/client';
import { updateOwnStudent } from '../src/api/endpoints/students';
import { studentRegistrationSchema, teacherRegistrationSchema } from '../src/features/onboarding/schemas';

jest.mock('../src/api/client', () => ({ apiClient: { patch: jest.fn() } }));

const student = {
  username: 'ivanova',
  firstname: 'Анна',
  lastname: 'Иванова',
  email: 'anna@example.com',
  password: 'secret123',
  birthday: '2005-09-01',
};

const teacher = { ...student, username: 'petrov', position: 'Доцент' };

describe('registration schemas', () => {
  it.each([
    ['student', studentRegistrationSchema, student],
    ['teacher', teacherRegistrationSchema, teacher],
  ] as const)('ask the %s for the gender', (_, schema, values) => {
    const result = schema.safeParse(values);
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([expect.objectContaining({ path: ['gender'], message: 'Укажите пол' })]);
  });

  it.each([
    ['student', studentRegistrationSchema, student],
    ['teacher', teacherRegistrationSchema, teacher],
  ] as const)("send the %s's gender with the registration", (_, schema, values) => {
    const result = schema.safeParse({ ...values, gender: 'FEMALE' });
    expect(result.success).toBe(true);
    expect(result.data?.gender).toBe('FEMALE');
  });

  it('rejects a value the backend does not know', () => {
    expect(studentRegistrationSchema.safeParse({ ...student, gender: 'OTHER' }).success).toBe(false);
  });
});

it('отправляет только поля учёбы, даже если объект содержит пол', async () => {
  jest.mocked(apiClient.patch).mockResolvedValueOnce({ data: {} });
  const profile = { groupId: null, gender: 'MALE' };
  await updateOwnStudent(profile);
  expect(apiClient.patch).toHaveBeenCalledWith('/students/me', { groupId: null });
});
