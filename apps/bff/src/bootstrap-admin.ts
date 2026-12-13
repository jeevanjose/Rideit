import { bootstrapAdmin, InputError } from './accounts.ts';

try {
  await bootstrapAdmin(process.env.RIDEIT_ADMIN_PASSWORD ?? '');
  console.log('Created admin@rideit.com.');
} catch (error) {
  console.error(error instanceof InputError ? error.message : 'Could not create the administrator.');
  process.exitCode = 1;
}
