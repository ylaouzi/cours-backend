import { PrismaClient, Role, Difficulty, CourseStatus, QuizType, ContentType } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();
const SALT_ROUNDS = 10;

async function main() {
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

  const course = await prisma.course.create({
    data: {
      title: 'Introduction to Web Development',
      description: 'Learn the fundamentals of HTML, CSS, and JavaScript.',
      difficulty: Difficulty.BEGINNER,
      status: CourseStatus.PUBLISHED,
      adminId: admin.id,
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
                  content: 'HTML stands for HyperText Markup Language...',
                },
                {
                  title: 'Common HTML tags',
                  position: 2,
                  contentType: ContentType.TEXT,
                  content: 'Tags like <div>, <p>, <a>, <img>...',
                },
              ],
            },
            quiz: {
              create: {
                type: QuizType.MODULE,
                passScore: 70,
                questions: {
                  create: [
                    {
                      text: 'What does HTML stand for?',
                      choices: {
                        create: [
                          { text: 'HyperText Markup Language', isCorrect: true },
                          { text: 'HighText Machine Language', isCorrect: false },
                          { text: 'Home Tool Markup Language', isCorrect: false },
                        ],
                      },
                    },
                  ],
                },
              },
            },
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
                  content: 'CSS stands for Cascading Style Sheets...',
                },
              ],
            },
            quiz: {
              create: {
                type: QuizType.MODULE,
                passScore: 70,
                questions: {
                  create: [
                    {
                      text: 'What does CSS stand for?',
                      choices: {
                        create: [
                          { text: 'Cascading Style Sheets', isCorrect: true },
                          { text: 'Creative Style System', isCorrect: false },
                          { text: 'Computer Style Sheets', isCorrect: false },
                        ],
                      },
                    },
                  ],
                },
              },
            },
          },
        ],
      },
      finalQuiz: {
        create: {
          type: QuizType.FINAL,
          passScore: 80,
          questions: {
            create: [
              {
                text: 'Which languages did this course cover?',
                choices: {
                  create: [
                    { text: 'HTML and CSS', isCorrect: true },
                    { text: 'Python and Java', isCorrect: false },
                    { text: 'C++ and Rust', isCorrect: false },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  });

  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: student.id, courseId: course.id } },
    update: {},
    create: {
      userId: student.id,
      courseId: course.id,
    },
  });

  console.log('Seed complete:');
  console.log(`  Admin:   ${admin.email} / admin1234`);
  console.log(`  Student: ${student.email} / student1234`);
  console.log(`  Course:  ${course.title} (${course.id})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
