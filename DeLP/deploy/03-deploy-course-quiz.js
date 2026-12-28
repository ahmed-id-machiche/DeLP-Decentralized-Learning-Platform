module.exports = async ({ getNamedAccounts, deployments }) => {
  const { deploy, log } = deployments;
  const { deployer } = await getNamedAccounts();

  const courseQuiz = await deploy("CourseQuiz", {
    from: deployer,
    args: [],
    log: true,
  });

  log(`CourseQuiz deployed at ${courseQuiz.address}`);
};

module.exports.tags = ["all", "coursequiz"];
