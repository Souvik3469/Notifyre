import { randomBytes, createHash } from 'crypto'
import { prisma } from '../src/client'

async function main() {
  const owner = await prisma.user.upsert({
    where: { email: 'dev@notifyre.local' },
    update: {},
    create: {
      email: 'dev@notifyre.local',
      name: 'Local Dev',
      passwordHash: 'unused-dev-seed',
      emailVerified: true,
    },
  })

  const project = await prisma.project.upsert({
    where: { id: 'seed-project' },
    update: {},
    create: {
      id: 'seed-project',
      name: 'Local Dev Project',
      ownerId: owner.id,
      mode: 'test',
      defaultChannels: ['inapp'],
    },
  })

  const rawKey = `nfy_test_${randomBytes(24).toString('hex')}`
  const keyHash = createHash('sha256').update(rawKey).digest('hex')

  await prisma.apiKey.upsert({
    where: { id: 'seed-api-key' },
    update: { keyHash, revokedAt: null },
    create: {
      id: 'seed-api-key',
      projectId: project.id,
      name: 'Local Dev Seed Key',
      keyHash,
      keyPrefix: rawKey.slice(0, 13),
    },
  })

  console.log('\nSeed complete.')
  console.log(`Project ID: ${project.id}`)
  console.log(`API Key (copy this, it will not be shown again): ${rawKey}\n`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
