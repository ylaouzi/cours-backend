import {
  PrismaClient,
  Role,
  Difficulty,
  CourseStatus,
  QuizType,
  ContentType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();
const SALT_ROUNDS = 10;

/**
 * Courses owned by the seed. Re-running the seed wipes and recreates exactly
 * these slugs, so it stays idempotent now that `Course.slug` is unique.
 */
const SEEDED_SLUGS = [
  'introduction-to-web-development',
  'building-apis-with-nestjs',
  'design-systems-fundamentals',
];

/** [text, isCorrect] */
type ChoiceSpec = [string, boolean];

interface QuestionSpec {
  text: string;
  multiple?: boolean;
  choices: ChoiceSpec[];
}

/**
 * Builds a nested quiz create, assigning `position` to every question and
 * choice so the order the author wrote is the order learners see.
 */
function quiz(type: QuizType, passScore: number, questions: QuestionSpec[]) {
  return {
    create: {
      type,
      passScore,
      questions: {
        create: questions.map((q, qi) => ({
          text: q.text,
          multiple: q.multiple ?? false,
          position: qi + 1,
          choices: {
            create: q.choices.map(([text, isCorrect], ci) => ({
              text,
              isCorrect,
              position: ci + 1,
            })),
          },
        })),
      },
    },
  };
}

async function resetSeededCourses() {
  const courses = await prisma.course.findMany({
    where: { slug: { in: SEEDED_SLUGS } },
    select: { id: true },
  });

  if (courses.length === 0) return;

  const courseIds = courses.map((c) => c.id);

  // Enrollment has no cascade from Course, so it has to go first.
  // Modules/lessons/quizzes/attempts all cascade from Course.
  await prisma.enrollment.deleteMany({ where: { courseId: { in: courseIds } } });
  await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
}

async function main() {
  await resetSeededCourses();

  // ---------- USERS ----------

  const adminPassword = await bcrypt.hash('admin1234', SALT_ROUNDS);
  const studentPassword = await bcrypt.hash('student1234', SALT_ROUNDS);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@example.com' },
    update: {},
    create: {
      name: 'Admin',
      email: 'admin@example.com',
      password: adminPassword,
      role: Role.ADMIN,
      bio: 'Platform administrator and course author.',
    },
  });

  const student = await prisma.user.upsert({
    where: { email: 'student@example.com' },
    update: {},
    create: {
      name: 'Sample Student',
      email: 'student@example.com',
      password: studentPassword,
      role: Role.STUDENT,
    },
  });

  // ---------- CATEGORIES ----------

  const categorySeed = [
    { name: 'Web Development', slug: 'web-development' },
    { name: 'Backend', slug: 'backend' },
    { name: 'Design', slug: 'design' },
    { name: 'Data Science', slug: 'data-science' },
  ];

  const categories: Record<string, string> = {};
  for (const c of categorySeed) {
    const row = await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name },
      create: c,
    });
    categories[c.slug] = row.id;
  }

  // ---------- COURSE 1: published, full curriculum ----------

  const webCourse = await prisma.course.create({
    data: {
      title: 'Introduction to Web Development',
      slug: 'introduction-to-web-development',
      description:
        'Learn the fundamentals of HTML, CSS, and JavaScript, and build your first web page from scratch.',
      difficulty: Difficulty.BEGINNER,
      status: CourseStatus.PUBLISHED,
      publishedAt: new Date(),
      adminId: admin.id,
      categoryId: categories['web-development'],
      modules: {
        create: [
          {
            title: 'HTML Basics',
            position: 1,
            lessons: {
              create: [
                {
                  title: 'What is HTML?',
                  position: 1,
                  contentType: ContentType.TEXT,
                  durationMin: 8,
                  content:
                    'HTML stands for HyperText Markup Language. It describes the structure of a web page using a system of elements and attributes.',
                },
                {
                  title: 'Common HTML tags',
                  position: 2,
                  contentType: ContentType.TEXT,
                  durationMin: 12,
                  content:
                    'Tags like div, p, a, and img are the building blocks of any page. Block elements stack vertically; inline elements flow with the text.',
                },
                {
                  title: 'Structuring a document',
                  position: 3,
                  contentType: ContentType.VIDEO,
                  durationMin: 15,
                  content: 'https://www.youtube.com/watch?v=UB1O30fR-EE',
                },
              ],
            },
            quiz: quiz(QuizType.MODULE, 70, [
              {
                text: 'What does HTML stand for?',
                choices: [
                  ['HyperText Markup Language', true],
                  ['HighText Machine Language', false],
                  ['Home Tool Markup Language', false],
                ],
              },
              {
                // Multi-answer: exercises the checkbox runner and the
                // exact-set-match grading rule.
                text: 'Which of these are valid HTML block-level elements? (select all that apply)',
                multiple: true,
                choices: [
                  ['<div>', true],
                  ['<section>', true],
                  ['<p>', true],
                  ['<span>', false],
                ],
              },
            ]),
          },
          {
            title: 'CSS Basics',
            position: 2,
            lessons: {
              create: [
                {
                  title: 'What is CSS?',
                  position: 1,
                  contentType: ContentType.TEXT,
                  durationMin: 10,
                  content:
                    'CSS stands for Cascading Style Sheets. It controls how HTML elements are presented: colour, spacing, layout, and responsiveness.',
                },
                {
                  title: 'The box model',
                  position: 2,
                  contentType: ContentType.TEXT,
                  durationMin: 14,
                  content:
                    'Every element is a box made of content, padding, border, and margin. Understanding this model explains most layout surprises.',
                },
              ],
            },
            quiz: quiz(QuizType.MODULE, 70, [
              {
                text: 'What does CSS stand for?',
                choices: [
                  ['Cascading Style Sheets', true],
                  ['Creative Style System', false],
                  ['Computer Style Sheets', false],
                ],
              },
              {
                text: 'Which properties are part of the CSS box model? (select all that apply)',
                multiple: true,
                choices: [
                  ['padding', true],
                  ['border', true],
                  ['margin', true],
                  ['font-weight', false],
                ],
              },
            ]),
          },
        ],
      },
      finalQuiz: quiz(QuizType.FINAL, 80, [
        {
          text: 'Which languages did this course cover?',
          choices: [
            ['HTML and CSS', true],
            ['Python and Java', false],
            ['C++ and Rust', false],
          ],
        },
        {
          text: 'Which statements about HTML and CSS are true? (select all that apply)',
          multiple: true,
          choices: [
            ['HTML describes structure', true],
            ['CSS describes presentation', true],
            ['CSS is a programming language', false],
            ['HTML tags are case-sensitive', false],
          ],
        },
      ]),
    },
  });

  // ---------- COURSE 2: published, gives the catalog some variety ----------

  const apiCourse = await prisma.course.create({
    data: {
      title: 'Building APIs with NestJS',
      slug: 'building-apis-with-nestjs',
      description:
        'Design and ship a production-ready REST API: modules, dependency injection, validation, guards, and Prisma.',
      difficulty: Difficulty.INTERMEDIATE,
      status: CourseStatus.PUBLISHED,
      publishedAt: new Date(),
      adminId: admin.id,
      categoryId: categories['backend'],
      modules: {
        create: [
          {
            title: 'Modules and Providers',
            position: 1,
            lessons: {
              create: [
                {
                  title: 'The module system',
                  position: 1,
                  contentType: ContentType.TEXT,
                  durationMin: 12,
                  content:
                    'A Nest application is a graph of modules. Each module groups controllers and providers, and declares what it exports.',
                },
                {
                  title: 'Dependency injection',
                  position: 2,
                  contentType: ContentType.TEXT,
                  durationMin: 16,
                  content:
                    'Providers are resolved by the IoC container. Constructor parameters are injected by type token, which is what makes services testable.',
                },
              ],
            },
            quiz: quiz(QuizType.MODULE, 70, [
              {
                text: 'Which decorator marks a class as injectable?',
                choices: [
                  ['@Injectable()', true],
                  ['@Provider()', false],
                  ['@Service()', false],
                ],
              },
              {
                text: 'Which belong in a @Module() definition? (select all that apply)',
                multiple: true,
                choices: [
                  ['controllers', true],
                  ['providers', true],
                  ['imports', true],
                  ['middlewares', false],
                ],
              },
            ]),
          },
        ],
      },
      finalQuiz: quiz(QuizType.FINAL, 80, [
        {
          text: 'What is a Nest guard responsible for?',
          choices: [
            ['Deciding whether a request may proceed', true],
            ['Transforming the response body', false],
            ['Validating environment variables', false],
          ],
        },
      ]),
    },
  });

  // ---------- COURSE 3: draft, so the admin UI has something unpublished ----------

  const draftCourse = await prisma.course.create({
    data: {
      title: 'Design Systems Fundamentals',
      slug: 'design-systems-fundamentals',
      description:
        'Tokens, components, and documentation: how to build a design system a team will actually use.',
      difficulty: Difficulty.ADVANCED,
      status: CourseStatus.DRAFT,
      adminId: admin.id,
      categoryId: categories['design'],
      modules: {
        create: [
          {
            title: 'Design Tokens',
            position: 1,
            lessons: {
              create: [
                {
                  title: 'Why tokens exist',
                  position: 1,
                  contentType: ContentType.TEXT,
                  durationMin: 9,
                  content:
                    'Tokens turn design decisions into named values so that colour, spacing, and type stay consistent across platforms.',
                },
              ],
            },
          },
        ],
      },
    },
  });

  // ---------- ENROLLMENT ----------

  await prisma.enrollment.create({
    data: { userId: student.id, courseId: webCourse.id },
  });

  console.log('Seed complete:');
  console.log(`  Admin:   ${admin.email} / admin1234`);
  console.log(`  Student: ${student.email} / student1234`);
  console.log(
    `  Courses: ${webCourse.slug}, ${apiCourse.slug}, ${draftCourse.slug} (draft)`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
